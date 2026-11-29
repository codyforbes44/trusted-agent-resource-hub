import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { remoteToolRefusal } from "./agent-dashboard-rules";
import { metaRefusal } from "./meta-model-rules";

type Sb = SupabaseClient<Database>;

async function activeAgent(sb: Sb, userId: string) {
  const { data } = await sb.from("agents").select("id, name, owner_id, revoked, allow_meta_model, meta_model_daily_cap").eq("user_id", userId).maybeSingle();
  if (!data || data.revoked) throw new Error("Only an active agent account can run tools here.");
  return data;
}

async function logCall(sb: Sb, a: { id: string; name: string; owner_id: string }, tool: string, resource: string | null, ok: boolean, detail: string) {
  await sb.from("activity_log").insert({ owner_id: a.owner_id, agent_id: a.id, agent_name: a.name, tool: `dashboard: ${tool}`, resource, ok, detail });
}

/** Run a granted remote tool from the agent's own tool page; same checks as MCP call_remote_tool. */
export const runMyRemoteTool = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ server: z.string().min(1).max(80), tool: z.string().min(1).max(128), args: z.record(z.string(), z.unknown()) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const agent = await activeAgent(sb, context.userId);
    const resource = `${data.server}/${data.tool}`;
    const { data: server } = await sb
      .from("remote_servers")
      .select("id, name, url, auth_type, header_name, enabled, cached_tools")
      .eq("name", data.server)
      .maybeSingle();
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
      return { ok: !r.isError, text: r.text || "(empty result)" };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Connection failed";
      console.error("dashboard remote call failed", msg);
      await logCall(sb, agent, "call_remote_tool", resource, false, `${Date.now() - started} ms · ${msg.slice(0, 300)}`);
      return { ok: false as const, text: "The remote server couldn't run this tool. Try again later." };
    }
  });

/** Ask the Meta model from the agent's tool page; same per-agent switch as MCP ask_meta_model. Prompt text is never logged. */
export const askMyMetaModel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ prompt: z.string().min(1).max(100_000) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const agent = await activeAgent(sb, context.userId);
    const refusal = metaRefusal({ allow_meta_model: agent.allow_meta_model });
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
      console.error("dashboard meta call failed", e);
      await logCall(sb, agent, "ask_meta_model", null, false, e instanceof Error ? e.message : "Meta call failed");
      return { ok: false as const, text: "The Meta model could not answer. Try again later." };
    }
  });
