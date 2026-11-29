import { ToolError, type ToolContext } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "./supabase";

export type AgentSession = Awaited<ReturnType<typeof resolveAgent>>;

/** Identify the calling agent by its OAuth client, enforce owner + revocation, and touch last_seen. */
export async function resolveAgent(ctx: ToolContext) {
  if (!ctx.isAuthenticated()) throw new ToolError("Not authenticated.");
  const ownerId = ctx.getUserId();
  const clientId = ctx.getClientId();
  if (!ownerId || !clientId) throw new ToolError("Missing caller identity.");
  const supabase = supabaseForUser(ctx);

  const { data: isOwner } = await supabase.rpc("is_owner");
  if (!isOwner) throw new ToolError("This account is not the owner of this hub.");

  let { data: agent } = await supabase
    .from("agents")
    .select("id, name, client_id, file_access, revoked, created_at")
    .eq("client_id", clientId)
    .maybeSingle();

  if (!agent) {
    const { data: created, error } = await supabase
      .from("agents")
      .insert({ owner_id: ownerId, client_id: clientId, name: `Agent ${clientId.slice(0, 8)}`, last_seen_at: new Date().toISOString() })
      .select("id, name, client_id, file_access, revoked, created_at")
      .single();
    if (error || !created) throw new ToolError("Could not register this agent.");
    agent = created;
  } else {
    await supabase.from("agents").update({ last_seen_at: new Date().toISOString() }).eq("id", agent.id);
  }

  if (agent.revoked) {
    await log({ supabase, ownerId, agent }, "access_denied", null, false, "Agent revoked");
    throw new ToolError("This agent's access has been revoked by the owner.");
  }
  return { supabase, ownerId, agent };
}

export async function log(
  s: { supabase: ReturnType<typeof supabaseForUser>; ownerId: string; agent: { id: string; name: string } },
  tool: string,
  resource: string | null,
  ok: boolean,
  detail?: string,
) {
  await s.supabase.from("activity_log").insert({
    owner_id: s.ownerId,
    agent_id: s.agent.id,
    agent_name: s.agent.name,
    tool,
    resource,
    ok,
    detail: detail ?? null,
  });
}
