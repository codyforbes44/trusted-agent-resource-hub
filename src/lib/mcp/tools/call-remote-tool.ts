import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";
import { loadGrantedServer } from "../remote";
import { injectFiles } from "../file-forward";
import { RemoteSession } from "../../remote-mcp.server";

export default defineTool({
  name: "call_remote_tool",
  title: "Call remote tool",
  description: "Run a permitted tool on a granted remote MCP server through the hub and return its result. Optionally attach stored files by name.",
  inputSchema: {
    server: z.string().min(1).max(80).describe("Server name from list_remote_servers."),
    tool: z.string().min(1).max(128).describe("Tool name from list_remote_tools."),
    arguments: z.record(z.string(), z.unknown()).optional().describe("Arguments matching the tool's input schema."),
    files: z
      .array(z.object({ argument: z.string().min(1).max(128), file: z.string().min(1).max(255) }))
      .max(10)
      .optional()
      .describe("Stored files to send: each puts a file (name or id from list_files) into the named argument. Text files arrive as text; others as { name, mimeType, base64 }. Needs the owner's permission."),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  handler: async ({ server: serverName, tool, arguments: args, files }, ctx) => {
    const s = await resolveAgent(ctx);
    const { server, allowFiles, isToolAllowed } = await loadGrantedServer(s, serverName, "call_remote_tool");
    const resource = `${serverName}/${tool}`;
    if (!isToolAllowed(tool)) {
      await log(s, "call_remote_tool", resource, false, "Tool not granted");
      throw new ToolError(`Tool "${tool}" on "${serverName}" is not available to this agent.`);
    }
    const callArgs = files?.length ? await injectFiles(s, resource, allowFiles, args ?? {}, files) : args ?? {};
    const started = Date.now();
    try {
      const session = await RemoteSession.open(server, ctx.signal);
      const r = await session.callTool(tool, callArgs);
      await log(s, "call_remote_tool", resource, !r.isError, `${Date.now() - started} ms${r.isError ? " · remote error" : ""}`);
      return { isError: r.isError, content: [{ type: "text", text: r.text || "(empty result)" }] };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Connection failed";
      await log(s, "call_remote_tool", resource, false, `${Date.now() - started} ms · ${msg.slice(0, 300)}`);
      return { isError: true, content: [{ type: "text", text: `Remote call failed: ${msg}` }] };
    }
  },
});
