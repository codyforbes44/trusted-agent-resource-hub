// Pure permission rules for sending stored files to remote servers (kept dependency-free for tests).
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_CALL_BYTES = 20 * 1024 * 1024;

export type ForwardCheck = {
  allowFiles: boolean;
  fileAccess: string;
  file: { agent_visible: boolean; size_bytes: number } | null;
  bytesSoFar: number;
};

/** Returns a refusal reason, or null when the file may be sent. */
export function forwardRefusal(c: ForwardCheck): string | null {
  if (!c.allowFiles) return "Sending files to this server is not allowed for this agent.";
  if (c.fileAccess === "none") return "This agent has no file access.";
  if (!c.file || !c.file.agent_visible) return "File not found.";
  if (c.file.size_bytes > MAX_FILE_BYTES) return "File is larger than 10 MB.";
  if (c.bytesSoFar + c.file.size_bytes > MAX_CALL_BYTES) return "Files in one call add up to more than 20 MB.";
  return null;
}
