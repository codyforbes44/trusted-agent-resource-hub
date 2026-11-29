// Shared owner-console actions. Typed console calls and live voice calls both go through here,
// so voice can never do more than the agent's own grants, caps and refusals allow.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { remoteToolRefusal } from "./agent-dashboard-rules";
import { metaRefusal } from "./meta-model-rules";
import { consoleAgentRefusal } from "./console-rules";

export type Sb = SupabaseClient<Database>;
export type ConsoleAgent = {
  id: string;
  name: string;
  owner_id: string;
  revoked: boolean;
  allow_meta_model: boolean;
  meta_model_daily_cap: number;
};
export type ConsoleResult = { ok: boolean; text: string; external?: string };

/** Owner-only: load the agent the console acts for. */
export async function loadConsoleAgent(sb: Sb, agentId: string): Promise<{ agent: ConsoleAgent | null; refusal: string | null }> {
  const { data: isOwner } = await sb.rpc("is_owner");
  if (!isOwner) throw new Error("Only the owner can use the agent console.");
  const { data } = await sb
    .from("agents")
    .select("id, name, owner_id, revoked, allow_meta_model, meta_model_daily_cap")
    .eq("id", agentId)
    .maybeSingle();
  return { agent: data, refusal: consoleAgentRefusal(data) };
}

export async function logConsole(sb: Sb, a: ConsoleAgent, tool: string, resource: string | null, ok: boolean, detail: string) {
  await sb.from("activity_log").insert({ owner_id: a.owner_id, agent_id: a.id, agent_name: a.name, tool: `console: ${tool}`, resource, ok, detail });
}

/** The agent's granted remote tools with their input schemas, from each server's cached tool list. */
export async function listConsoleGrants(sb: Sb, agentId: string) {
  const { data } = await sb
    .from("agent_remote_grants")
    .select("allowed_tools, remote_servers(name, enabled, cached_tools)")
    .eq("agent_id", agentId);
  return (data ?? []).flatMap((g) => {
    const s = g.remote_servers as { name: string; enabled: boolean; cached_tools: unknown } | null;
    if (!s || !s.enabled) return [];
    const all = (Array.isArray(s.cached_tools) ? s.cached_tools : []) as Array<{ name?: string; description?: string; inputSchema?: unknown }>;
    const tools = all
      .filter((t) => typeof t.name === "string" && (g.allowed_tools === null || g.allowed_tools.includes(t.name)))
      .map((t) => ({ name: t.name as string, description: (t.description ?? "").slice(0, 300), inputSchema: t.inputSchema ?? null }));
    return [{ server: s.name, tools }];
  });
}

export async function runConsoleRemoteTool(
  sb: Sb,
  agent: ConsoleAgent,
  input: { server: string; tool: string; args: Record<string, unknown> },
  signal?: AbortSignal,
): Promise<ConsoleResult> {
  const resource = `${input.server}/${input.tool}`;
  const { data: server } = await sb.from("remote_servers").select("id, name, url, auth_type, header_name, enabled").eq("name", input.server).maybeSingle();
  const { data: grant } = server
    ? await sb.from("agent_remote_grants").select("allowed_tools").eq("agent_id", agent.id).eq("server_id", server.id).maybeSingle()
    : { data: null };
  const refusal = remoteToolRefusal(server, grant, input.tool);
  if (refusal || !server) {
    await logConsole(sb, agent, "call_remote_tool", resource, false, refusal ?? "Not granted");
    return { ok: false, text: refusal ?? "Not granted" };
  }
  const started = Date.now();
  try {
    const { RemoteSession } = await import("./remote-mcp.server");
    const { withCreds } = await import("./remote-creds.server");
    const session = await RemoteSession.open(await withCreds(server), signal);
    const r = await session.callTool(input.tool, input.args);
    await logConsole(sb, agent, "call_remote_tool", resource, !r.isError, `${Date.now() - started} ms${r.isError ? " · remote error" : ""}`);
    return { ok: !r.isError, text: r.text || "(empty result)", external: server.name };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Connection failed";
    console.error("console remote call failed", msg);
    await logConsole(sb, agent, "call_remote_tool", resource, false, `${Date.now() - started} ms · ${msg.slice(0, 300)}`);
    return { ok: false, text: "The remote server couldn't run this tool. Try again later." };
  }
}

/** Prompt text is never logged. Counts against the agent's daily Meta cap. */
export async function runConsoleMeta(sb: Sb, agent: ConsoleAgent, prompt: string): Promise<ConsoleResult> {
  const refusal = metaRefusal(agent);
  if (refusal) {
    await logConsole(sb, agent, "ask_meta_model", null, false, refusal);
    return { ok: false, text: refusal };
  }
  const { checkMetaDailyCap } = await import("./meta-model-cap.server");
  const cap = await checkMetaDailyCap(sb, agent);
  if (cap.refusal) {
    await logConsole(sb, agent, "ask_meta_model", null, false, cap.refusal);
    return { ok: false, text: cap.refusal };
  }
  const started = Date.now();
  try {
    const { askMetaModel } = await import("./meta-model.server");
    const text = await askMetaModel(prompt);
    await logConsole(sb, agent, "ask_meta_model", null, true, `${Date.now() - started} ms`);
    return { ok: true, text };
  } catch (e) {
    console.error("console meta call failed", e);
    await logConsole(sb, agent, "ask_meta_model", null, false, e instanceof Error ? e.message.slice(0, 300) : "Meta call failed");
    return { ok: false, text: "The Meta model could not answer. Try again later." };
  }
}
