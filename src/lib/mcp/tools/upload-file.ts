import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";

export default defineTool({
  name: "upload_file",
  title: "Upload file",
  description: "Create a new file in the hub. Requires read-and-write file access.",
  inputSchema: {
    name: z.string().min(1).max(200).regex(/^[^/\\]+$/, "No slashes in file names.").describe("File name, e.g. notes.md"),
    content: z.string().max(2_000_000).describe("File contents: plain text, or base64 when encoding is 'base64'."),
    encoding: z.enum(["text", "base64"]).optional().describe("Defaults to text."),
    mime_type: z.string().max(100).optional().describe("Defaults to text/plain for text."),
    folder: z.string().max(200).optional().describe("Folder name; omit for root."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ name, content, encoding, mime_type, folder }, ctx) => {
    const s = await resolveAgent(ctx);
    if (s.agent.file_access !== "write") {
      await log(s, "upload_file", name, false, "No write access");
      throw new ToolError("This agent does not have write access to files.");
    }
    let body: Uint8Array;
    if (encoding === "base64") {
      const bin = atob(content);
      body = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) body[i] = bin.charCodeAt(i);
    } else {
      body = new TextEncoder().encode(content);
    }
    const mime = mime_type ?? (encoding === "base64" ? "application/octet-stream" : "text/plain");
    const path = `${s.ownerId}/${crypto.randomUUID()}-${name}`;
    const { error: upErr } = await s.supabase.storage.from("agent-files").upload(path, body, { contentType: mime });
    if (upErr) throw new ToolError("Upload failed.");
    const { data: row, error } = await s.supabase
      .from("files")
      .insert({ owner_id: s.ownerId, name, folder: folder ?? "", storage_path: path, size_bytes: body.byteLength, mime_type: mime })
      .select("id")
      .single();
    if (error || !row) throw new ToolError("Could not save file record.");
    await log(s, "upload_file", name, true, `${body.byteLength} B`);
    return { content: [{ type: "text", text: `Uploaded ${name} (id ${row.id}).` }], structuredContent: { file_id: row.id } };
  },
});
