import { ToolError, type ToolContext } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "./supabase";
import { newAgentMetaModelDefaults } from "../meta-model-rules";

export type AgentSession = Awaited<ReturnType<typeof resolveAgent>>;

/** Identify the calling agent by its OAuth client, enforce owner + revocation, and touch last_seen. */
export async function resolveAgent(ctx: ToolContext) {
  if (!ctx.isAuthenticated()) throw new ToolError("Not authenticated.");
  const userId = ctx.getUserId();
  const clientId = ctx.getClientId();
  if (!userId || !clientId) {
    const { recordAuthFailure } = await import("../mcp-auth-log.server");
    await recordAuthFailure({ reason: "missing_client_claim", clientId: clientId ?? null, account: userId ?? null }, "tool layer");
    throw new ToolError("Missing caller identity.");
  }
  const supabase = supabaseForUser(ctx);

  const { data: isOwner } = await supabase.rpc("is_owner");
  if (!isOwner) return resolveAgentAccount(supabase, userId);

  let { data: agent } = await supabase
    .from("agents")
    .select("id, name, client_id, file_access, revoked, created_at")
    .eq("client_id", clientId)
    .maybeSingle();

  if (!agent) {
    const { data: created, error } = await supabase
      .from("agents")
      .insert({ owner_id: userId, client_id: clientId, name: `Agent ${clientId.slice(0, 8)}`, file_access: "none", last_seen_at: new Date().toISOString(), ...newAgentMetaModelDefaults() })
      .select("id, name, client_id, file_access, revoked, created_at")
      .single();
    if (error || !created) throw new ToolError("Could not register this agent.");
    agent = created;
  } else {
    await supabase.from("agents").update({ last_seen_at: new Date().toISOString() }).eq("id", agent.id);
  }
  const ownerId = userId;

  if (agent.revoked) {
    await log({ supabase, ownerId, agent }, "access_denied", null, false, "Agent revoked");
    throw new ToolError("This agent's access has been revoked by the owner.");
  }
  return { supabase, ownerId, agent };
}

/** A non-owner caller must be an agent account the owner linked; it acts for the owner under agent RLS. */
async function resolveAgentAccount(supabase: ReturnType<typeof supabaseForUser>, userId: string) {
  const { data: agent } = await supabase
    .from("agents")
    .select("id, name, client_id, file_access, revoked, created_at, owner_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (!agent) {
    const { recordAuthFailure } = await import("../mcp-auth-log.server");
    const { data: u } = await supabase.auth.getUser();
    await recordAuthFailure({ reason: "unknown_agent", clientId: null, account: u.user?.email ?? userId });
    throw new ToolError("This account is not linked to an agent on this hub. Ask the owner to add it on the Agents page.");
  }
  if (agent.revoked) {
    const { recordAuthFailure } = await import("../mcp-auth-log.server");
    const { data: u } = await supabase.auth.getUser();
    await recordAuthFailure({ reason: "agent_revoked", clientId: agent.client_id, account: u.user?.email ?? userId }, `agent=${agent.name}`);
    throw new ToolError("This agent's access has been revoked by the owner.");
  }
  await supabase.rpc("touch_my_agent");
  return { supabase, ownerId: agent.owner_id, agent };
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
