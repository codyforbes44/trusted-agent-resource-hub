import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";

export default defineTool({
  name: "mark_instructions_read",
  title: "Mark instructions read",
  description: "Mark instructions from list_instructions as read so they are not returned again.",
  inputSchema: { ids: z.array(z.string().uuid()).min(1).max(100).describe("Instruction ids.") },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ ids }, ctx) => {
    const s = await resolveAgent(ctx);
    const { data: grants } = await s.supabase.from("agent_remote_grants").select("server_id").eq("agent_id", s.agent.id).eq("allow_instructions", true);
    const serverIds = (grants ?? []).map((g) => g.server_id);
    if (serverIds.length === 0) {
      await log(s, "mark_instructions_read", null, false, "Not allowed");
      throw new ToolError("This agent may not read instructions from any server.");
    }
    const { data } = await s.supabase.from("remote_instructions")
      .update({ read_at: new Date().toISOString(), read_by_agent_id: s.agent.id })
      .in("id", ids).in("server_id", serverIds).select("id");
    await log(s, "mark_instructions_read", null, true, `${data?.length ?? 0} marked`);
    return { content: [{ type: "text", text: `Marked ${data?.length ?? 0} as read.` }], structuredContent: { marked: data?.length ?? 0 } };
  },
});
