import { ToolError } from "@lovable.dev/mcp-js";
import { log, type AgentSession } from "./agent";

/** Load a remote server the calling agent is allowed to use, or refuse and log. */
export async function loadGrantedServer(s: AgentSession, serverName: string, tool: string) {
  const { data: server } = await s.supabase
    .from("remote_servers")
    .select("id, name, url, kind, auth_type, header_name, enabled, cached_tools")
    .eq("name", serverName)
    .maybeSingle();
  const { data: grant } = server
    ? await s.supabase.from("agent_remote_grants").select("allowed_tools, allow_files, allowed_methods").eq("agent_id", s.agent.id).eq("server_id", server.id).maybeSingle()
    : { data: null };
  if (!server || !grant) {
    await log(s, tool, serverName, false, "Server not granted");
    throw new ToolError(`Remote server "${serverName}" is not available to this agent.`);
  }
  if (!server.enabled) {
    await log(s, tool, serverName, false, "Server disabled");
    throw new ToolError(`Remote server "${serverName}" is turned off by the owner.`);
  }
  const allowed = grant.allowed_tools;
  const { withCreds } = await import("../remote-creds.server");
  return { server: await withCreds(server), allowFiles: grant.allow_files, allowedMethods: grant.allowed_methods, isToolAllowed: (name: string) => allowed === null || allowed.includes(name) };
}
