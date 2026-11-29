// Pure rules for remote OAuth tokens and the instruction inbox (dependency-free for tests).
export const INBOX_MAX_CHARS = 20_000;
export const INBOX_MAX_PER_HOUR = 50;
export const OAUTH_PENDING_TTL_MS = 15 * 60 * 1000;

/** Refresh a token that expires within a minute. */
export function needsRefresh(expiresAt: number | null | undefined, now = Date.now()) {
  return typeof expiresAt === "number" && expiresAt - now < 60_000;
}

/** Constant-time comparison of two hex digests. */
export function hashesMatch(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function bearerFrom(header: string | null) {
  const m = /^Bearer\s+(.+)$/i.exec(header ?? "");
  return m?.[1] ? m[1].trim() : null;
}

/** Why an agent may not read a server's instructions, or null when it may. */
export function instructionRefusal(grant: { allow_instructions: boolean } | null) {
  if (!grant) return "This server is not available to this agent.";
  if (!grant.allow_instructions) return "Reading instructions from this server is not allowed for this agent.";
  return null;
}

export async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomToken(bytes = 32) {
  const u = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
