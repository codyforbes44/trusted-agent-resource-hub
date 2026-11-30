// Shared owner-console actions. Typed console calls and live voice calls both go through here,
// so voice can never do more than the agent's own grants, caps and refusals allow.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { remoteToolRefusal } from "./agent-dashboard-rules";
import { metaRefusal } from "./meta-model-rules";
import { consoleAgentRefusal } from "./console-rules";
import { agentFileFilter } from "./file-directory";

export type Sb = SupabaseClient<Database>;
export type ConsoleAgent = {
  id: string;
  name: string;
  owner_id: string;
  revoked: boolean;
  allow_meta_model: boolean;
  meta_model_daily_cap: number;
  file_access: string;
  user_id: string | null;
  /** Activity prefix: "console" for the owner acting, "dashboard" for the agent's own account. */
  logAs?: "console" | "dashboard";
};
const AGENT_COLS = "id, name, owner_id, revoked, allow_meta_model, meta_model_daily_cap, file_access, user_id";
export type ConsoleResult = { ok: boolean; text: string; external?: string };

/** Owner-only: load the agent the console acts for. */
export async function loadConsoleAgent(sb: Sb, agentId: string): Promise<{ agent: ConsoleAgent | null; refusal: string | null }> {
  const { data: isOwner } = await sb.rpc("is_owner");
  if (!isOwner) throw new Error("Only the owner can use the agent console.");
  const { data } = await sb
    .from("agents")
    .select(AGENT_COLS)
    .eq("id", agentId)
    .maybeSingle();
  return { agent: data, refusal: consoleAgentRefusal(data) };
}

/** Agent-account caller: its own linked agent row (agent-scoped RLS), or null. */
export async function loadOwnAgent(sb: Sb, userId: string): Promise<ConsoleAgent | null> {
  const { data } = await sb.from("agents").select(AGENT_COLS).eq("user_id", userId).maybeSingle();
  return data ? { ...data, logAs: "dashboard" } : null;
}

export async function logConsole(sb: Sb, a: ConsoleAgent, tool: string, resource: string | null, ok: boolean, detail: string) {
  await sb.from("activity_log").insert({ owner_id: a.owner_id, agent_id: a.id, agent_name: a.name, tool: `${a.logAs ?? "console"}: ${tool}`, resource, ok, detail });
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

/** Agent-visible files this agent may see; refuses without file access. */
export async function runConsoleListFiles(sb: Sb, agent: ConsoleAgent): Promise<ConsoleResult> {
  if (agent.file_access !== "read" && agent.file_access !== "write") {
    await logConsole(sb, agent, "list_files", null, false, "No file access");
    return { ok: false, text: "This agent has no file access." };
  }
  const { data } = await sb
    .from("files")
    .select("id, name, folder, mime_type, size_bytes")
    .eq("owner_id", agent.owner_id)
    .or(await agentFileFilter(sb, agent.id))
    .order("updated_at", { ascending: false })
    .limit(100);
  const files = data ?? [];
  await logConsole(sb, agent, "list_files", null, true, `${files.length} files`);
  return { ok: true, text: JSON.stringify(files.map((f) => ({ id: f.id, name: (f.folder ? f.folder + "/" : "") + f.name, type: f.mime_type, bytes: f.size_bytes }))) };
}

/** Read one agent-visible text file by id or exact name, capped for speech. */
export async function runConsoleReadFile(sb: Sb, agent: ConsoleAgent, file: string): Promise<ConsoleResult> {
  const { voiceFileRefusal, VOICE_FILE_CHARS } = await import("./voice-rules");
  const isId = /^[0-9a-f-]{36}$/i.test(file);
  const q = sb.from("files").select("id, name, storage_path, mime_type, size_bytes, agent_visible").eq("owner_id", agent.owner_id).or(await agentFileFilter(sb, agent.id));
  const { data: rows } = await (isId ? q.eq("id", file) : q.eq("name", file)).limit(1);
  const row = rows?.[0] ?? null;
  const refusal = voiceFileRefusal(agent.file_access, row, true);
  if (refusal || !row) {
    await logConsole(sb, agent, "read_file", file, false, refusal ?? "Not found");
    return { ok: false, text: refusal ?? "File not found." };
  }
  const { data: blob, error } = await sb.storage.from("agent-files").download(row.storage_path);
  if (error || !blob) {
    await logConsole(sb, agent, "read_file", row.name, false, "Download failed");
    return { ok: false, text: "Could not open the file." };
  }
  const text = await blob.text();
  await logConsole(sb, agent, "read_file", row.name, true, `${text.length} chars`);
  return { ok: true, text: text.length > VOICE_FILE_CHARS ? `${text.slice(0, VOICE_FILE_CHARS)}\n[…file continues; only the start was read]` : text };
}

/** Names of granted secrets only; values never leave the vault in a call. */
export async function runConsoleListSecrets(sb: Sb, agent: ConsoleAgent): Promise<ConsoleResult> {
  const { voiceSecretNames } = await import("./voice-rules");
  const { data } = await sb.from("secret_grants").select("secrets(name)").eq("agent_id", agent.id);
  const names = voiceSecretNames((data ?? []).flatMap((g) => (g.secrets ? [g.secrets.name] : [])));
  await logConsole(sb, agent, "list_secrets", null, true, `${names.length} granted`);
  return { ok: true, text: JSON.stringify({ secrets: names, note: "Names only. Values are never available in a call; the agent can reveal one on its dashboard." }) };
}
