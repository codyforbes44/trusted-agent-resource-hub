export type ScopedFile = { agent_id: string | null; agent_visible: boolean };

export function canAccessAgentFile(fileAccess: string, agentId: string, file: ScopedFile | null, specificallyShared = false): boolean {
  if (fileAccess !== "read" && fileAccess !== "write") return false;
  return !!file && (file.agent_id === agentId || (file.agent_id === null && file.agent_visible) || specificallyShared);
}

export function agentUploadDirectory(agent: { id: string; name: string }, folder?: string) {
  const requested = folder?.trim();
  const parts = requested ? requested.split("/") : [];
  if (parts.some((part) => part === "." || part === ".." || !part) || requested?.includes("\\")) throw new Error("Invalid directory.");
  return { agent_id: agent.id, folder: requested ? (requested === agent.name || requested.startsWith(`${agent.name}/`) ? requested : `${agent.name}/${requested}`) : agent.name };
}

export function agentStoragePath(ownerId: string, agentId: string, name: string) {
  if (/[/\\]/.test(name)) throw new Error("Invalid file name.");
  return `${ownerId}/agents/${agentId}/${crypto.randomUUID()}-${name}`;
}