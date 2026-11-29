import { compactVerify, createRemoteJWKSet } from "jose";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { MCP_BUILD_MARKER, bearerToken, classifyAuthFailure, type AuthFailure, type SignatureVerdict } from "./mcp-auth-rules";

const HOURLY_CAP = 500;

// Same direct issuer the MCP server validates against (src/lib/mcp/index.ts).
const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";
export const MCP_ISSUER = `https://${projectRef}.supabase.co/auth/v1`;

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

/** Check only the signature against the auth server's public keys; claims are classified separately. */
export async function checkSignature(token: string): Promise<SignatureVerdict> {
  try {
    jwks ??= createRemoteJWKSet(new URL(`${MCP_ISSUER}/.well-known/jwks.json`), { timeoutDuration: 3000 });
    await compactVerify(token, jwks);
    return "valid";
  } catch (e) {
    const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "";
    if (["ERR_JWS_SIGNATURE_VERIFICATION_FAILED", "ERR_JWKS_NO_MATCHING_KEY", "ERR_JWS_INVALID", "ERR_JOSE_ALG_NOT_ALLOWED", "ERR_JOSE_NOT_SUPPORTED"].includes(code)) return "invalid";
    return "unchecked";
  }
}

/** Classify and record a rejected /mcp request. Never stores the token. */
export async function logRejectedMcpRequest(authHeader: string | null, status: number) {
  const token = bearerToken(authHeader);
  const signature = token ? await checkSignature(token) : "unchecked";
  const f = classifyAuthFailure(authHeader, { issuer: MCP_ISSUER, signature });
  await recordAuthFailure(f, `status=${status}; sig=${signature}; iss=${f.issuer ?? "-"}`);
}

/** Record a failed MCP sign-in. Never receives or stores token values. */
export async function recordAuthFailure(f: AuthFailure, detail?: string) {
  try {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await supabaseAdmin.from("mcp_auth_failures").select("id", { count: "exact", head: true }).gte("created_at", since);
    if ((count ?? 0) >= HOURLY_CAP) return;
    const text = `${MCP_BUILD_MARKER}${detail ? `; ${detail}` : ""}`.slice(0, 300);
    await supabaseAdmin.from("mcp_auth_failures").insert({ reason: f.reason, client_id: f.clientId, account: f.account, detail: text });
  } catch (e) {
    console.error("auth failure log failed", e instanceof Error ? e.message : "unknown");
  }
}
