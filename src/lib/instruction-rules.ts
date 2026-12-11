// Pure rules for Build D: instruction quarantine and file source tags.
// The database (migration 0021) enforces the same rules with RLS; these
// helpers keep the UI, MCP tools, and tests describing them identically.

export type InstructionSource = "external" | "manual";
export type FileSource = "manual" | "inbox" | "remote" | "conversation" | "agent" | "api";

export type InstructionLike = {
  source: string;
  server_id: string | null;
  approved_at: string | null;
};

/** Agents may only ever see approved instructions. External rows arrive
 *  unapproved (quarantined); manual owner rows are approved on entry. */
export function isAgentVisibleInstruction(i: InstructionLike): boolean {
  return i.approved_at !== null;
}

export function isQuarantined(i: InstructionLike): boolean {
  return i.approved_at === null;
}

/** "Manual" for owner-entered rows, otherwise the sending server's name
 *  (e.g. Ani, Zapier), falling back to a generic external label. */
export function instructionSourceLabel(i: { source: string; serverName?: string | null | undefined }): string {
  if (i.source === "manual") return "Manual";
  return i.serverName?.trim() || "External";
}

/** Row fields for an owner-entered instruction: no server, approved now. */
export function manualInstructionDefaults(now: string, ownerId: string) {
  return { source: "manual" as const, server_id: null, approved_at: now, approved_by: ownerId };
}

/** Row fields for an instruction arriving from a remote server: quarantined. */
export function externalInstructionDefaults() {
  return { source: "external" as const, approved_at: null, approved_by: null };
}

const FILE_SOURCE_LABELS: Record<string, string> = {
  manual: "Manual",
  inbox: "Inbox",
  remote: "Remote",
  conversation: "Conversation",
  agent: "Agent",
  api: "API",
};

export function fileSourceLabel(source: string | null | undefined): string {
  return FILE_SOURCE_LABELS[source ?? "manual"] ?? "Manual";
}
