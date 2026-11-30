import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";
import { agentFileFilter } from "../../file-directory";

export default defineTool({
  name: "delete_file",
  title: "Delete file",
  description: "Permanently delete a file by id. Requires read-and-write file access.",
  inputSchema: { file_id: z.string().uuid().describe("File id from list_files.") },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ file_id }, ctx) => {
    const s = await resolveAgent(ctx);
    if (s.agent.file_access !== "write") {
      await log(s, "delete_file", file_id, false, "No write access");
      throw new ToolError("This agent does not have write access to files.");
    }
    const { data: file } = await s.supabase.from("files").select("id, name, storage_path, agent_visible").eq("id", file_id).eq("owner_id", s.ownerId).or(await agentFileFilter(s.supabase, s.agent.id)).maybeSingle();
    if (!file) throw new ToolError("File not found.");
    await s.supabase.storage.from("agent-files").remove([file.storage_path]);
    await s.supabase.from("files").delete().eq("id", file.id);
    await log(s, "delete_file", file.name, true);
    return { content: [{ type: "text", text: `Deleted ${file.name}.` }] };
  },
});
