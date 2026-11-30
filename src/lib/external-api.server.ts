// Relays one HTTP request to an owner-added REST API using its encrypted key. Never returns the key.
import { decryptSecret } from "./crypto.server";
import { buildExternalUrl, EXTERNAL_API_MAX_CHARS } from "./hub-api-rules";

export type RestServer = { url: string; auth_type: string; header_name: string | null; ciphertext: string | null };

export async function callExternalApi(s: RestServer, method: string, path: string, body: unknown, signal?: AbortSignal) {
  const key = s.auth_type !== "none" && s.ciphertext ? await decryptSecret(s.ciphertext) : null;
  const headers: Record<string, string> = { Accept: "application/json, text/plain;q=0.9, */*;q=0.5" };
  if (key && s.auth_type === "bearer") headers["Authorization"] = `Bearer ${key}`;
  if (key && s.auth_type === "header" && s.header_name) headers[s.header_name] = key;
  const url = buildExternalUrl(s.url, path, key && s.auth_type === "query" && s.header_name ? { name: s.header_name, value: key } : undefined);
  const hasBody = body !== undefined && method !== "GET" && method !== "HEAD";
  if (hasBody) headers["Content-Type"] = typeof body === "string" ? "text/plain" : "application/json";
  const timeout = AbortSignal.timeout(25_000);
  const res = await fetch(url, {
    method, headers, redirect: "manual",
    ...(hasBody ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  let text = method === "HEAD" ? "" : await res.text();
  if (key) text = text.split(key).join("[redacted]");
  if (text.length > EXTERNAL_API_MAX_CHARS) text = text.slice(0, EXTERNAL_API_MAX_CHARS) + "\n[truncated by hub]";
  return { status: res.status, ok: res.ok, contentType: res.headers.get("content-type") ?? "", text };
}
