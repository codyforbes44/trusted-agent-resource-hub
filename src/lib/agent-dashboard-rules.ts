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
