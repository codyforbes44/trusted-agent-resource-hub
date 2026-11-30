import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** RLS also applies, but owner-backed MCP/console calls must scope to the acting agent. */
export async function agentFileFilter(sb: SupabaseClient<Database>, agentId: string) {
  const { data, error } = await sb.from("file_agent_shares").select("file_id").eq("agent_id", agentId).limit(1000);
  if (error) throw error;
  const ids = (data ?? []).map((s) => s.file_id);
  return `agent_id.eq.${agentId},and(agent_id.is.null,agent_visible.eq.true)${ids.length ? `,id.in.(${ids.join(",")})` : ""}`;
}