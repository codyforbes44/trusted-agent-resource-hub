// Pure permission rules for moving files between the hub and remote servers (dependency-free for tests).
export const INLINE_MAX_BYTES = 2 * 1024 * 1024; // larger files are sent as a short-lived link
export const MAX_FILE_BYTES = 50 * 1024 * 1024; // bucket limit
export const MAX_INLINE_CALL_BYTES = 20 * 1024 * 1024;
export const LINK_TTL_SECONDS = 600;

export type ForwardCheck = {
  allowFiles: boolean;
  fileAccess: string;
  file: { agent_visible: boolean; size_bytes: number } | null;
  inlineBytesSoFar: number;
  directoryScoped?: boolean;
};

export const sendsAsLink = (size: number) => size > INLINE_MAX_BYTES;

/** Returns a refusal reason, or null when the file may be sent. */
export function forwardRefusal(c: ForwardCheck): string | null {
  if (!c.allowFiles) return "Sending files to this server is not allowed for this agent.";
  if (c.fileAccess === "none") return "This agent has no file access.";
  if (!c.file || (!c.directoryScoped && !c.file.agent_visible)) return "File not found.";
  if (c.file.size_bytes > MAX_FILE_BYTES) return "File is larger than 50 MB.";
  if (!sendsAsLink(c.file.size_bytes) && c.inlineBytesSoFar + c.file.size_bytes > MAX_INLINE_CALL_BYTES)
    return "Files in one call add up to more than 20 MB.";
  return null;
}

/** Saving a remote result as a stored file needs read-and-write file access. */
export function saveRefusal(fileAccess: string): string | null {
  return fileAccess === "write" ? null : "This agent does not have write access to files.";
}
