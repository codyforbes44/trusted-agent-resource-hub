export type AuthFailureReason = "missing_token" | "invalid_token" | "wrong_audience" | "missing_client_claim" | "unknown_agent";

export type AuthFailure = { reason: AuthFailureReason; clientId: string | null; account: string | null };

function decodePayload(token: string): Record<string, unknown> | null {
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

/** Categorise a rejected /mcp request from its Authorization header. Never returns the token. */
export function classifyAuthFailure(authHeader: string | null, nowSec = Math.floor(Date.now() / 1000), audience = "authenticated"): AuthFailure {
  if (!authHeader || !/^Bearer\s+\S/i.test(authHeader)) return { reason: "missing_token", clientId: null, account: null };
  const payload = decodePayload(authHeader.replace(/^Bearer\s+/i, "").trim());
  if (!payload) return { reason: "invalid_token", clientId: null, account: null };
  const clientId = str(payload["client_id"]);
  const account = str(payload["email"]);
  const base = { clientId, account };
  const exp = payload["exp"];
  if (typeof exp === "number" && exp < nowSec) return { reason: "invalid_token", ...base };
  const aud = payload["aud"];
  const auds = Array.isArray(aud) ? aud : [aud];
  if (!auds.includes(audience)) return { reason: "wrong_audience", ...base };
  if (!clientId) return { reason: "missing_client_claim", ...base };
  return { reason: "invalid_token", ...base };
}
