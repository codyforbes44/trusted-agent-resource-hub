/** Who sees what after sign-in: the owner's hub, an agent's own dashboard, a revoked page, or the plain notice. */
export type DashboardAccess = "owner" | "agent" | "revoked" | "none";

export function dashboardAccess(isOwner: boolean, agent: { revoked: boolean } | null): DashboardAccess {
  if (isOwner) return "owner";
  if (!agent) return "none";
  return agent.revoked ? "revoked" : "agent";
}

/** File actions an agent may take from her dashboard, mirroring the MCP file tools. */
export function fileActions(access: string) {
  return { read: access === "read" || access === "write", write: access === "write" };
}

/** Why an agent may not run a remote tool from her dashboard, or null when she may. Mirrors call_remote_tool. */
export function remoteToolRefusal(
  server: { enabled: boolean } | null,
  grant: { allowed_tools: string[] | null } | null,
  tool: string,
): string | null {
  if (!server || !grant) return "This server isn't granted to you.";
  if (!server.enabled) return "The owner has turned this server off.";
  if (grant.allowed_tools !== null && !grant.allowed_tools.includes(tool)) return "This tool isn't granted to you.";
  return null;
}
