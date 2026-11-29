import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { META_MODEL_ACTIVITY_TOOLS, metaDailyCapRefusal, utcDayStart } from "./meta-model-rules";

type Client = SupabaseClient<Database>;

/** Count MCP and dashboard Meta calls in the current UTC day, then enforce the agent's cap. */
export async function checkMetaDailyCap(db: Client, agent: { id: string; meta_model_daily_cap: number }) {
  const { count, error } = await db
    .from("activity_log")
    .select("id", { count: "exact", head: true })
    .eq("agent_id", agent.id)
    .in("tool", [...META_MODEL_ACTIVITY_TOOLS])
    .gte("created_at", utcDayStart());
  if (error) throw new Error("Could not check daily Meta model usage.");
  const used = count ?? 0;
  return { used, refusal: metaDailyCapRefusal(used, agent.meta_model_daily_cap) };
}
