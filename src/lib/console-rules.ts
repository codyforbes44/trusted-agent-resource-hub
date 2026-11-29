// Pure rules for the owner's talk-to-agent console (dependency-free for tests).
export function consoleAgentRefusal(agent: { revoked: boolean } | null): string | null {
  if (!agent) return "This agent no longer exists.";
  if (agent.revoked) return "This agent is revoked, so the console can't act for it.";
  return null;
}

export type AvatarStatus = "revoked" | "active" | "idle";
/** Active when the agent was seen within the last 15 minutes. */
export function avatarStatus(a: { revoked: boolean; last_seen_at: string | null }, now = Date.now()): AvatarStatus {
  if (a.revoked) return "revoked";
  if (a.last_seen_at && now - new Date(a.last_seen_at).getTime() < 15 * 60 * 1000) return "active";
  return "idle";
}

/** The argument a plain-text console message fills: the tool's first required string field, else its only string field. */
export function textArgName(inputSchema: unknown): string | null {
  const s = inputSchema as { required?: unknown; properties?: Record<string, { type?: unknown }> } | null;
  const props = s?.properties ?? {};
  const strings = Object.keys(props).filter((k) => props[k]?.type === "string");
  const req = Array.isArray(s?.required) ? (s.required as unknown[]).filter((k): k is string => typeof k === "string" && strings.includes(k)) : [];
  return req[0] ?? (strings.length === 1 ? strings[0]! : null);
}
