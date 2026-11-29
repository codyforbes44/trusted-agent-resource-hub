import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { remoteToolRefusal } from "./agent-dashboard-rules";
import { metaRefusal } from "./meta-model-rules";
import { consoleAgentRefusal } from "./console-rules";

type Sb = SupabaseClient<Database>;
type Agent = { id: string; name: string; owner_id: string; revoked: boolean; allow_meta_model: boolean; meta_model_daily_cap: number };

/** Owner-only: load the agent the console acts for. Console calls must pass that agent's own grants. */
async function consoleAgent(sb: Sb, agentId: string): Promise<{ agent: Agent | null; refusal: string | null }> {
  const { data: isOwner } = await sb.rpc("is_owner");
  if (!isOwner) throw new Error("Only the owner can use the agent console.");
  const { data } = await sb.from("agents").select("id, name, owner_id, revoked, allow_meta_model, meta_model_daily_cap").eq("id", agentId).maybeSingle();
  return { agent: data, refusal: consoleAgentRefusal(data) };
}

async function logCall(sb: Sb, a: Agent, tool: string, resource: string | null, ok: boolean, detail: string) {
  await sb.from("activity_log").insert({ owner_id: a.owner_id, agent_id: a.id, agent_name: a.name, tool: `console: ${tool}`, resource, ok, detail });
}

export const consoleRunRemoteTool = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ agentId: z.string().uuid(), server: z.string().min(1).max(80), tool: z.string().min(1).max(128), args: z.record(z.string(), z.unknown()) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const { agent, refusal: agentRefusal } = await consoleAgent(sb, data.agentId);
    if (!agent || agentRefusal) return { ok: false as const, text: agentRefusal ?? "Not allowed" };
    const resource = `${data.server}/${data.tool}`;
    const { data: server } = await sb.from("remote_servers").select("id, name, url, auth_type, header_name, enabled").eq("name", data.server).maybeSingle();
    const { data: grant } = server
      ? await sb.from("agent_remote_grants").select("allowed_tools").eq("agent_id", agent.id).eq("server_id", server.id).maybeSingle()
      : { data: null };
    const refusal = remoteToolRefusal(server, grant, data.tool);
    if (refusal || !server) {
      await logCall(sb, agent, "call_remote_tool", resource, false, refusal ?? "Not granted");
      return { ok: false as const, text: refusal ?? "Not granted" };
    }
    const started = Date.now();
    try {
      const { RemoteSession } = await import("./remote-mcp.server");
      const { withCreds } = await import("./remote-creds.server");
      const session = await RemoteSession.open(await withCreds(server));
      const r = await session.callTool(data.tool, data.args);
      await logCall(sb, agent, "call_remote_tool", resource, !r.isError, `${Date.now() - started} ms${r.isError ? " · remote error" : ""}`);
      return { ok: !r.isError, text: r.text || "(empty result)", external: server.name };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Connection failed";
      console.error("console remote call failed", msg);
      await logCall(sb, agent, "call_remote_tool", resource, false, `${Date.now() - started} ms · ${msg.slice(0, 300)}`);
      return { ok: false as const, text: "The remote server couldn't run this tool. Try again later." };
    }
  });

/** Prompt text is never logged. Counts against the agent's daily Meta cap. */
export const consoleAskMeta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ agentId: z.string().uuid(), prompt: z.string().min(1).max(100_000) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const { agent, refusal: agentRefusal } = await consoleAgent(sb, data.agentId);
    if (!agent || agentRefusal) return { ok: false as const, text: agentRefusal ?? "Not allowed" };
    const refusal = metaRefusal(agent);
    if (refusal) {
      await logCall(sb, agent, "ask_meta_model", null, false, refusal);
      return { ok: false as const, text: refusal };
    }
    const { checkMetaDailyCap } = await import("./meta-model-cap.server");
    const cap = await checkMetaDailyCap(sb, agent);
    if (cap.refusal) {
      await logCall(sb, agent, "ask_meta_model", null, false, cap.refusal);
      return { ok: false as const, text: cap.refusal };
    }
    const started = Date.now();
    try {
      const { askMetaModel } = await import("./meta-model.server");
      const text = await askMetaModel(data.prompt);
      await logCall(sb, agent, "ask_meta_model", null, true, `${Date.now() - started} ms`);
      return { ok: true as const, text };
    } catch (e) {
      console.error("console meta call failed", e);
      await logCall(sb, agent, "ask_meta_model", null, false, e instanceof Error ? e.message.slice(0, 300) : "Meta call failed");
      return { ok: false as const, text: "The Meta model could not answer. Try again later." };
    }
  });
