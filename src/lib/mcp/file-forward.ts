import { ToolError } from "@lovable.dev/mcp-js";
import { log, type AgentSession } from "./agent";
import { forwardRefusal, sendsAsLink, LINK_TTL_SECONDS, saveRefusal } from "./file-forward-rules";
import { agentFileFilter } from "../file-directory";
import { agentStoragePath, agentUploadDirectory } from "../file-directory-rules";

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
    const q = s.supabase.from("files").select("id, name, storage_path, mime_type, size_bytes, agent_visible").eq("owner_id", s.ownerId).or(await agentFileFilter(s.supabase, s.agent.id));
    const { data: file } = await (UUID.test(f.file) ? q.eq("id", f.file) : q.eq("name", f.file)).limit(1).maybeSingle();
    const refusal = forwardRefusal({ allowFiles, fileAccess: s.agent.file_access, file, directoryScoped: true, inlineBytesSoFar: bytes });
    if (refusal || !file) {
      await log(s, "send_file", `${resource} ← ${f.file}`, false, refusal ?? "File not found.");
      throw new ToolError(`${refusal} (${f.file})`);
    }
    if (sendsAsLink(file.size_bytes)) {
      const { data: link, error: linkErr } = await s.supabase.storage.from("agent-files").createSignedUrl(file.storage_path, LINK_TTL_SECONDS);
      if (linkErr || !link) {
        await log(s, "send_file", `${resource} ← ${file.name}`, false, "Link failed");
        throw new ToolError(`Could not create a link for "${file.name}".`);
      }
      out[f.argument] = {
        name: file.name, mimeType: file.mime_type, sizeBytes: file.size_bytes,
        url: link.signedUrl, expiresAt: new Date(Date.now() + LINK_TTL_SECONDS * 1000).toISOString(),
      };
      await log(s, "send_file", `${resource} ← ${file.name}`, true, `${file.size_bytes} bytes · link (${LINK_TTL_SECONDS / 60} min)`);
      continue;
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

/** Store a remote tool's text result as a new file in the hub. */
export async function saveResult(s: AgentSession, resource: string, name: string, text: string, folder?: string) {
  const refusal = saveRefusal(s.agent.file_access);
  if (refusal) {
    await log(s, "save_result", `${resource} → ${name}`, false, refusal);
    throw new ToolError(refusal);
  }
  const body = new TextEncoder().encode(text);
  const mime = /\.json$/i.test(name) ? "application/json" : /\.md$/i.test(name) ? "text/markdown" : "text/plain";
  const directory = agentUploadDirectory(s.agent, folder);
  const path = agentStoragePath(s.ownerId, s.agent.id, name);
  const { error: upErr } = await s.supabase.storage.from("agent-files").upload(path, body, { contentType: mime });
  if (upErr) throw new ToolError("Could not save the result.");
  const { data: row, error } = await s.supabase
    .from("files")
    .insert({ owner_id: s.ownerId, name, ...directory, agent_visible: false, source: "agent", storage_path: path, size_bytes: body.byteLength, mime_type: mime })
    .select("id")
    .single();
  if (error || !row) throw new ToolError("Could not save the result.");
  await log(s, "save_result", `${resource} → ${name}`, true, `${body.byteLength} B`);
  return row.id;
}
