import { defineTool } from "@lovable.dev/mcp-js";
import { resolveAgent, log } from "../agent";

export default defineTool({
  name: "list_remote_servers",
  title: "List remote servers",
  description: "List the remote MCP servers the owner lets this agent use through the hub.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    const s = await resolveAgent(ctx);
    const { data: grants } = await s.supabase
      .from("agent_remote_grants")
      .select("allowed_tools, remote_servers(name, enabled)")
      .eq("agent_id", s.agent.id);
    const servers = (grants ?? [])
      .filter((g) => g.remote_servers?.enabled)
      .map((g) => ({ name: g.remote_servers!.name, tools: g.allowed_tools === null ? "all" : g.allowed_tools.join(", ") }));
    await log(s, "list_remote_servers", null, true);
    return {
      content: [{ type: "text", text: servers.length ? servers.map((x) => `${x.name} — tools: ${x.tools}`).join("\n") : "No remote servers granted." }],
      structuredContent: { servers },
    };
  },
});
