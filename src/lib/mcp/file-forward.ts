import { ToolError } from "@lovable.dev/mcp-js";
import { log, type AgentSession } from "./agent";
import { forwardRefusal } from "./file-forward-rules";

const isText = (mime: string) => mime.startsWith("text/") || /json|xml|javascript|yaml|csv|markdown|sql/.test(mime);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Load the requested stored files and put their contents into the remote call's arguments. */
export async function injectFiles(
  s: AgentSession,
  resource: string,
  allowFiles: boolean,
  args: Record<string, unknown>,
  files: { argument: string; file: string }[],
) {
  const out = { ...args };
  let bytes = 0;
  for (const f of files) {
    const q = s.supabase.from("files").select("id, name, storage_path, mime_type, size_bytes, agent_visible");
    const { data: file } = await (UUID.test(f.file) ? q.eq("id", f.file) : q.eq("name", f.file)).limit(1).maybeSingle();
    const refusal = forwardRefusal({ allowFiles, fileAccess: s.agent.file_access, file, bytesSoFar: bytes });
    if (refusal || !file) {
      await log(s, "send_file", `${resource} ← ${f.file}`, false, refusal ?? "File not found.");
      throw new ToolError(`${refusal} (${f.file})`);
    }
    const { data: blob, error } = await s.supabase.storage.from("agent-files").download(file.storage_path);
    if (error || !blob) {
      await log(s, "send_file", `${resource} ← ${file.name}`, false, "Download failed");
      throw new ToolError(`Could not load "${file.name}".`);
    }
    bytes += file.size_bytes;
    if (isText(file.mime_type)) {
      out[f.argument] = await blob.text();
    } else {
      const u8 = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
      out[f.argument] = { name: file.name, mimeType: file.mime_type, base64: btoa(bin) };
    }
    await log(s, "send_file", `${resource} ← ${file.name}`, true, `${file.size_bytes} bytes`);
  }
  return out;
}
