import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";
import { loadGrantedServer } from "../remote";
import { RemoteSession } from "../../remote-mcp.server";

export default defineTool({
  name: "list_remote_tools",
  title: "List remote tools",
  description: "List the tools this agent may call on a granted remote server, with their input schemas.",
  inputSchema: { server: z.string().min(1).max(80).describe("Server name from list_remote_servers.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
  handler: async ({ server: serverName }, ctx) => {
    const s = await resolveAgent(ctx);
    const { server, isToolAllowed } = await loadGrantedServer(s, serverName, "list_remote_tools");
    try {
      const session = await RemoteSession.open(server, ctx.signal);
      const tools = (await session.listTools()).filter((t) => isToolAllowed(t.name));
      await log(s, "list_remote_tools", serverName, true);
      return { content: [{ type: "text", text: JSON.stringify(tools, null, 2) }] };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Connection failed";
      await log(s, "list_remote_tools", serverName, false, msg.slice(0, 300));
      return { isError: true, content: [{ type: "text", text: `Could not reach "${serverName}": ${msg}` }] };
    }
  },
});
