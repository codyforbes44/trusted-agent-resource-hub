export type AuthFailureReason =
  | "missing_token"
  | "malformed_token"
  | "bad_signature"
  | "token_expired"
  | "wrong_issuer"
  | "wrong_audience"
  | "missing_client_claim"
  | "unknown_agent"
  | "agent_revoked"
  | "rejected_other";

export type AuthFailure = { reason: AuthFailureReason; clientId: string | null; account: string | null; issuer?: string | null };

/** Bump when the /mcp auth logging changes; sent as the x-hub-mcp-build header and stored in each row's detail. */
export const MCP_BUILD_MARKER = "mcp-agent-directories-v3";

/** Result of checking the token signature against the auth server's published keys. */
export type SignatureVerdict = "valid" | "invalid" | "unchecked";

export function bearerToken(authHeader: string | null): string | null {
  if (!authHeader || !/^Bearer\s+\S/i.test(authHeader)) return null;
  return authHeader.replace(/^Bearer\s+/i, "").trim();
}

export function decodePayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const v: unknown = JSON.parse(json);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const str = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 200) : null);

type Opts = { now?: number; audience?: string; issuer?: string | null; signature?: SignatureVerdict };

/**
 * Categorise a rejected /mcp request from its Authorization header. Never returns the token.
 * Order: missing → malformed → bad signature → expired → issuer → audience → client claim.
 */
export function classifyAuthFailure(authHeader: string | null, opts: Opts = {}): AuthFailure {
  const { now = Math.floor(Date.now() / 1000), audience = "authenticated", issuer = null, signature = "unchecked" } = opts;
  const token = bearerToken(authHeader);
  if (!token) return { reason: "missing_token", clientId: null, account: null };
  const payload = decodePayload(token);
  if (!payload) return { reason: "malformed_token", clientId: null, account: null };
  const base = { clientId: str(payload["client_id"]), account: str(payload["email"]) ?? str(payload["sub"]), issuer: str(payload["iss"]) };
  if (signature === "invalid") return { reason: "bad_signature", ...base };
  const exp = payload["exp"];
  if (typeof exp === "number" && exp < now) return { reason: "token_expired", ...base };
  if (issuer && base.issuer !== issuer) return { reason: "wrong_issuer", ...base };
  const aud = payload["aud"];
  const auds = Array.isArray(aud) ? aud : [aud];
  if (!auds.includes(audience)) return { reason: "wrong_audience", ...base };
  if (!base.clientId) return { reason: "missing_client_claim", ...base };
  return { reason: "rejected_other", ...base };
}
