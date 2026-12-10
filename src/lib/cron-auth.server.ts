/** App-owned scheduled routes use Gemini's shared secret; platform cron helpers stay managed. */
export async function authenticateCronRequest(request: Request): Promise<Response | null> {
  const secret = process.env["GEMINI_CRON_SECRET"];
  if (!secret) return new Response("Server configuration error", { status: 500 });
  const token = /^Bearer ([^\s,]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return new Response("Unauthorized", { status: 401 });
  const { createHash, timingSafeEqual } = await import("node:crypto");
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(token), digest(secret)) ? null : new Response("Unauthorized", { status: 401 });
}