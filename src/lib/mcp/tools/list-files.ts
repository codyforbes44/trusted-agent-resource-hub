import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";

export default defineTool({
  name: "list_files",
  title: "List files",
  description: "List files the owner made available to agents, optionally filtered by folder or a name search.",
  inputSchema: {
    folder: z.string().max(200).optional().describe("Only files in this folder (exact match, '' for root)."),
    search: z.string().max(200).optional().describe("Case-insensitive substring of the file name."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ folder, search }, ctx) => {
    const s = await resolveAgent(ctx);
    if (s.agent.file_access === "none") {
      await log(s, "list_files", null, false, "No file access");
      throw new ToolError("This agent has no file access.");
    }
    let q = s.supabase
      .from("files")
      .select("id, name, folder, size_bytes, mime_type, updated_at")
      .eq("agent_visible", true)
      .order("updated_at", { ascending: false })
      .limit(200);
    if (folder !== undefined) q = q.eq("folder", folder);
    if (search) q = q.ilike("name", `%${search}%`);
    const { data, error } = await q;
    if (error) throw new ToolError(error.message);
    await log(s, "list_files", folder ?? null, true, `${data.length} files`);
    const files = data.map((f) => ({ ...f }));
    return {
      content: [{ type: "text", text: files.length ? files.map((f) => `${f.id}  ${f.folder ? f.folder + "/" : ""}${f.name}  (${f.mime_type}, ${f.size_bytes} B)`).join("\n") : "No files." }],
      structuredContent: { files },
    };
  },
});
