import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent } from "../agent";

export default defineTool({
  name: "list_activity",
  title: "List my activity",
  description: "List this agent's own recent tool calls in the hub.",
  inputSchema: { limit: z.number().int().min(1).max(100).optional().describe("Max entries, default 20.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ limit }, ctx) => {
    const s = await resolveAgent(ctx);
    const { data } = await s.supabase
      .from("activity_log")
      .select("tool, resource, ok, created_at")
      .eq("agent_id", s.agent.id)
      .order("created_at", { ascending: false })
      .limit(limit ?? 20);
    const entries = (data ?? []).map((e) => ({ ...e }));
    return {
      content: [{ type: "text", text: entries.map((e) => `${e.created_at}  ${e.ok ? "ok " : "ERR"}  ${e.tool}${e.resource ? " " + e.resource : ""}`).join("\n") || "No activity yet." }],
      structuredContent: { entries },
    };
  },
});
