// Pure rules for hub-issued API keys and REST relay requests (dependency-free for tests).
export const HUB_KEY_PREFIX = "hub_";
export const HUB_KEY_RATE_PER_MINUTE = 120;
export const EXTERNAL_API_MAX_CHARS = 200_000;
export const HUB_API_ACTIONS = [
  "whoami", "list_files", "read_file", "upload_file", "delete_file", "list_secrets", "get_secret",
  "list_activity", "list_remote_servers", "call_remote_tool", "call_external_api",
] as const;
export type HubApiAction = (typeof HUB_API_ACTIONS)[number];

export function looksLikeHubKey(token: string | null): token is string {
  return !!token && token.startsWith(HUB_KEY_PREFIX) && token.length >= 20 && token.length <= 200;
}

/** First characters shown in the UI after creation. */
export function keyDisplayPrefix(key: string) {
  return key.slice(0, HUB_KEY_PREFIX.length + 6);
}

export function expiryFromDays(days: number | null, now = Date.now()) {
  return days === null ? null : new Date(now + days * 86_400_000).toISOString();
}

/** Why a stored key may not be used, or null when it may. */
export function hubKeyRefusal(row: { revoked_at: string | null; expires_at: string | null } | null, now = Date.now()) {
  if (!row) return "Unknown API key.";
  if (row.revoked_at) return "This API key was revoked.";
  if (row.expires_at && Date.parse(row.expires_at) <= now) return "This API key has expired.";
  return null;
}

export const READ_METHODS = ["GET", "HEAD"] as const;
export const HTTP_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

/** allowed_methods null = all methods. */
export function isMethodAllowed(allowed: string[] | null, method: string) {
  return allowed === null || allowed.includes(method.toUpperCase());
}

/** Join a relative path onto the saved base URL; refuse anything that leaves the base. */
export function buildExternalUrl(base: string, path: string, query?: { name: string; value: string }) {
  const b = new URL(base);
  if (b.protocol !== "https:") throw new Error("API address must start with https://");
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith("//") || path.includes("\\")) throw new Error("Use a path relative to the API address.");
  const basePath = b.pathname.endsWith("/") ? b.pathname : `${b.pathname}/`;
  const u = new URL(path.replace(/^\/+/, ""), `${b.origin}${basePath}`);
  if (u.origin !== b.origin || !(u.pathname + "/").startsWith(basePath) && u.pathname !== b.pathname) throw new Error("Path leaves the API address.");
  if (decodeURIComponent(u.pathname).split("/").includes("..")) throw new Error("Path leaves the API address.");
  if (query) u.searchParams.set(query.name, query.value);
  return u.toString();
}
