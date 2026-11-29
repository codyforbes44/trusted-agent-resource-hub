import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { AuthFailure } from "./mcp-auth-rules";

const HOURLY_CAP = 500;

/** Record a failed MCP sign-in. Never receives or stores token values. */
export async function recordAuthFailure(f: AuthFailure, detail?: string) {
  try {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await supabaseAdmin.from("mcp_auth_failures").select("id", { count: "exact", head: true }).gte("created_at", since);
    if ((count ?? 0) >= HOURLY_CAP) return;
    await supabaseAdmin.from("mcp_auth_failures").insert({ reason: f.reason, client_id: f.clientId, account: f.account, detail: detail?.slice(0, 200) ?? null });
  } catch (e) {
    console.error("auth failure log failed", e instanceof Error ? e.message : "unknown");
  }
}
