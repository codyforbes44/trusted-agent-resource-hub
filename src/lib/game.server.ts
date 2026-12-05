import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { hashesMatch, sha256Hex } from "@/lib/remote-rules";

type Db = SupabaseClient<Database>;

export const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "content-type" };
export const gameReply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** Owner id for a valid game code, or null. */
export async function resolveGameCode(code: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const hash = await sha256Hex(code);
  const { data } = await supabaseAdmin.from("game_settings").select("owner_id, code_hash").eq("code_hash", hash).maybeSingle();
  if (!data || !hashesMatch(hash, data.code_hash)) return null;
  return { ownerId: data.owner_id, db: supabaseAdmin as Db };
}

export async function overHourlyCap(db: Db, table: "game_moments" | "game_interactions" | "game_posts", ownerId: string, cap: number) {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db.from(table).select("id", { count: "exact", head: true }).eq("owner_id", ownerId).gte("created_at", since);
  return (count ?? 0) >= cap;
}

export async function logGame(db: Db, ownerId: string, tool: string, detail: string) {
  await db.from("activity_log").insert({ owner_id: ownerId, agent_name: "Island game", tool, detail: detail.slice(0, 300) });
}
