import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";
import { agentFileFilter } from "../../file-directory";

const MAX_BYTES = 2 * 1024 * 1024;
const isText = (mime: string) => mime.startsWith("text/") || /json|xml|javascript|yaml|csv|markdown|sql/.test(mime);

export default defineTool({
  name: "read_file",
  title: "Read file",
  description: "Read a file's contents by id. Text files return text; other files return base64 (max 2 MB).",
  inputSchema: { file_id: z.string().uuid().describe("File id from list_files.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ file_id }, ctx) => {
    const s = await resolveAgent(ctx);
    if (s.agent.file_access === "none") throw new ToolError("This agent has no file access.");
    const { data: file } = await s.supabase
      .from("files")
      .select("id, name, storage_path, mime_type, size_bytes, agent_visible")
      .eq("id", file_id)
      .eq("owner_id", s.ownerId)
      .or(await agentFileFilter(s.supabase, s.agent.id))
      .maybeSingle();
    if (!file) {
      await log(s, "read_file", file_id, false, "Not found or hidden");
      throw new ToolError("File not found.");
    }
    if (file.size_bytes > MAX_BYTES) throw new ToolError("File is larger than 2 MB; too big to return.");
    const { data: blob, error } = await s.supabase.storage.from("agent-files").download(file.storage_path);
    if (error || !blob) throw new ToolError("Could not download the file.");
    await log(s, "read_file", file.name, true);
    if (isText(file.mime_type)) {
      return { content: [{ type: "text", text: await blob.text() }] };
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    const base64 = btoa(bin);
    if (file.mime_type.startsWith("image/")) {
      return { content: [{ type: "image", data: base64, mimeType: file.mime_type }] };
    }
    return { content: [{ type: "text", text: `base64:${base64}` }] };
  },
});
