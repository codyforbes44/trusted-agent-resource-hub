import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";
import { loadGrantedServer } from "../remote";
import { RemoteSession } from "../../remote-mcp.server";

export default defineTool({
  name: "call_remote_tool",
  title: "Call remote tool",
  description: "Run a permitted tool on a granted remote MCP server through the hub and return its result.",
  inputSchema: {
    server: z.string().min(1).max(80).describe("Server name from list_remote_servers."),
    tool: z.string().min(1).max(128).describe("Tool name from list_remote_tools."),
    arguments: z.record(z.string(), z.unknown()).optional().describe("Arguments matching the tool's input schema."),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  handler: async ({ server: serverName, tool, arguments: args }, ctx) => {
    const s = await resolveAgent(ctx);
    const { server, isToolAllowed } = await loadGrantedServer(s, serverName, "call_remote_tool");
    const resource = `${serverName}/${tool}`;
    if (!isToolAllowed(tool)) {
      await log(s, "call_remote_tool", resource, false, "Tool not granted");
      throw new ToolError(`Tool "${tool}" on "${serverName}" is not available to this agent.`);
    }
    const started = Date.now();
    try {
      const session = await RemoteSession.open(server, ctx.signal);
      const r = await session.callTool(tool, args ?? {});
      await log(s, "call_remote_tool", resource, !r.isError, `${Date.now() - started} ms${r.isError ? " · remote error" : ""}`);
      return { isError: r.isError, content: [{ type: "text", text: r.text || "(empty result)" }] };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Connection failed";
      await log(s, "call_remote_tool", resource, false, `${Date.now() - started} ms · ${msg.slice(0, 300)}`);
      return { isError: true, content: [{ type: "text", text: `Remote call failed: ${msg}` }] };
    }
  },
});
