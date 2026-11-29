// OAuth 2.1 (MCP authorization) client for remote servers that need an account sign-in.
import { decryptSecret, encryptSecret } from "./crypto.server";
import { needsRefresh, randomToken, sha256Hex, OAUTH_PENDING_TTL_MS } from "./remote-rules";

export type OAuthMeta = {
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint?: string | undefined;
  issuer?: string | undefined;
  client_id: string;
  client_secret?: string | undefined;
  redirect_uri: string;
  resource: string;
  scope?: string | undefined;
};
type Tokens = { access_token: string; refresh_token?: string | undefined; expires_at?: number | undefined };

const j = async (r: Response) => {
  if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(r.url).host}`);
  return r.json() as Promise<Record<string, unknown>>;
};
const tryJson = async (url: string) => {
  try {
    const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    return r.ok ? ((await r.json()) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

async function discover(serverUrl: string) {
  const u = new URL(serverUrl);
  // 1) resource metadata from the 401 challenge, 2) well-known paths
  let prmUrl: string | null = null;
  try {
    const r = await fetch(serverUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      signal: AbortSignal.timeout(10_000),
    });
    const m = /resource_metadata="([^"]+)"/.exec(r.headers.get("www-authenticate") ?? "");
    if (m?.[1]) prmUrl = m[1];
  } catch { /* fall through */ }
  const path = u.pathname.replace(/\/$/, "");
  const prm =
    (prmUrl && (await tryJson(prmUrl))) ||
    (await tryJson(`${u.origin}/.well-known/oauth-protected-resource${path}`)) ||
    (await tryJson(`${u.origin}/.well-known/oauth-protected-resource`));
  const as = (Array.isArray(prm?.["authorization_servers"]) ? (prm!["authorization_servers"] as string[])[0] : null) ?? u.origin;
  const a = new URL(as);
  const ap = a.pathname.replace(/\/$/, "");
  const meta =
    (await tryJson(`${a.origin}/.well-known/oauth-authorization-server${ap}`)) ||
    (await tryJson(`${a.origin}/.well-known/openid-configuration${ap}`)) ||
    (await tryJson(`${as.replace(/\/$/, "")}/.well-known/openid-configuration`));
  if (!meta?.["authorization_endpoint"] || !meta["token_endpoint"]) throw new Error("This server does not offer account sign-in (no OAuth details found).");
  const scopes = Array.isArray(prm?.["scopes_supported"]) ? (prm!["scopes_supported"] as string[]).join(" ") : undefined;
  return {
    authorization_endpoint: String(meta["authorization_endpoint"]),
    token_endpoint: String(meta["token_endpoint"]),
    registration_endpoint: meta["registration_endpoint"] ? String(meta["registration_endpoint"]) : undefined,
    issuer: meta["issuer"] ? String(meta["issuer"]) : undefined,
    resource: typeof prm?.["resource"] === "string" ? (prm["resource"] as string) : serverUrl,
    scope: scopes,
  };
}

/** Discover, register the hub as a client, and build the sign-in URL. Returns values to store. */
export async function beginOAuth(serverUrl: string, redirectUri: string) {
  const d = await discover(serverUrl);
  if (!d.registration_endpoint) throw new Error("This server needs a pre-registered app; automatic sign-in setup isn't supported.");
  const reg = await j(
    await fetch(d.registration_endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "Trusted Agent Resource Hub",
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      }),
      signal: AbortSignal.timeout(10_000),
    }),
  );
  const meta: OAuthMeta = {
    ...d,
    client_id: String(reg["client_id"]),
    client_secret: reg["client_secret"] ? String(reg["client_secret"]) : undefined,
    redirect_uri: redirectUri,
  };
  const state = randomToken();
  const verifier = randomToken(48);
  const challenge = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)))))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const auth = new URL(meta.authorization_endpoint);
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("client_id", meta.client_id);
  auth.searchParams.set("redirect_uri", redirectUri);
  auth.searchParams.set("code_challenge", challenge);
  auth.searchParams.set("code_challenge_method", "S256");
  auth.searchParams.set("state", state);
  auth.searchParams.set("resource", meta.resource);
  if (meta.scope) auth.searchParams.set("scope", meta.scope);
  const { client_secret, ...publicMeta } = meta;
  return {
    authorizeUrl: auth.toString(),
    oauth_meta: publicMeta,
    oauth_state_hash: await sha256Hex(state),
    oauth_pending: await encryptSecret(JSON.stringify({ verifier, client_secret, created: Date.now() })),
  };
}

async function tokenRequest(meta: OAuthMeta, clientSecret: string | undefined, body: Record<string, string>) {
  const params = new URLSearchParams({ ...body, client_id: meta.client_id, resource: meta.resource });
  if (clientSecret) params.set("client_secret", clientSecret);
  const r = await j(
    await fetch(meta.token_endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: params,
      signal: AbortSignal.timeout(15_000),
    }),
  );
  if (!r["access_token"]) throw new Error("Sign-in did not return an access token.");
  const t: Tokens & { client_secret?: string | undefined } = {
    access_token: String(r["access_token"]),
    refresh_token: r["refresh_token"] ? String(r["refresh_token"]) : (body["refresh_token"] ?? undefined),
    expires_at: typeof r["expires_in"] === "number" ? Date.now() + (r["expires_in"] as number) * 1000 : undefined,
    client_secret: clientSecret,
  };
  return t;
}

/** Finish sign-in: exchange the code using the stored pending verifier. */
export async function finishOAuth(meta: OAuthMeta, pendingCipher: string, code: string) {
  const p = JSON.parse(await decryptSecret(pendingCipher)) as { verifier: string; client_secret?: string | undefined; created: number };
  if (Date.now() - p.created > OAUTH_PENDING_TTL_MS) throw new Error("Sign-in took too long. Try again.");
  const t = await tokenRequest(meta, p.client_secret, { grant_type: "authorization_code", code, redirect_uri: meta.redirect_uri, code_verifier: p.verifier });
  return encryptSecret(JSON.stringify(t));
}

/** Get a valid access token for a server, refreshing (and saving) it when it is about to expire. */
export async function getAccessToken(
  s: { id?: string | undefined; oauth_meta: unknown; oauth_ciphertext: string | null },
  force = false,
): Promise<string> {
  if (!s.oauth_ciphertext || !s.oauth_meta) throw new Error("Sign-in needed: connect this server's account first.");
  const meta = s.oauth_meta as OAuthMeta;
  const t = JSON.parse(await decryptSecret(s.oauth_ciphertext)) as Tokens & { client_secret?: string | undefined };
  if (!force && !needsRefresh(t.expires_at)) return t.access_token;
  if (!t.refresh_token) throw new Error("Sign-in needed: the account sign-in expired.");
  const fresh = await tokenRequest(meta, t.client_secret, { grant_type: "refresh_token", refresh_token: t.refresh_token });
  const cipher = await encryptSecret(JSON.stringify(fresh));
  if (s.id) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("remote_servers").update({ oauth_ciphertext: cipher }).eq("id", s.id);
  }
  s.oauth_ciphertext = cipher;
  return fresh.access_token;
}
