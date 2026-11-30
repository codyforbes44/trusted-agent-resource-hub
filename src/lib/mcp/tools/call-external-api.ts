import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";
import { loadGrantedServer } from "../remote";
import { HTTP_METHODS, isMethodAllowed } from "../../hub-api-rules";
import { wrapUntrustedExternalContent } from "../../remote-content";

export default defineTool({
  name: "call_external_api",
  title: "Call external API",
  description: "Send one HTTP request to an API service the owner connected (its key is added by the hub and never shown).",
  inputSchema: {
    server: z.string().min(1).max(80).describe("API name from list_remote_servers."),
    method: z.enum(HTTP_METHODS).describe("HTTP method."),
    path: z.string().max(2000).describe("Path relative to the API address, e.g. /v1/items?limit=5."),
    body: z.unknown().optional().describe("JSON body (or text) for POST/PUT/PATCH/DELETE."),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  handler: async ({ server: serverName, method, path, body }, ctx) => {
    const s = await resolveAgent(ctx);
    const { server, allowedMethods } = await loadGrantedServer(s, serverName, "call_external_api");
    const resource = `${serverName} ${method} ${path.slice(0, 200)}`;
    if (server.kind !== "rest") throw new ToolError(`"${serverName}" is an MCP server. Use call_remote_tool.`);
    if (!isMethodAllowed(allowedMethods, method)) {
      await log(s, "call_external_api", resource, false, "Method not granted");
      throw new ToolError(`${method} requests to "${serverName}" are not allowed for this agent.`);
    }
    const started = Date.now();
    try {
      const { callExternalApi } = await import("../../external-api.server");
      const r = await callExternalApi(server, method, path, body, ctx.signal);
      await log(s, "call_external_api", resource, r.ok, `HTTP ${r.status} · ${Date.now() - started} ms`);
      return { isError: !r.ok, content: [{ type: "text", text: wrapUntrustedExternalContent(serverName, `HTTP ${r.status}\n${r.text || "(empty body)"}`) }] };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Request failed";
      await log(s, "call_external_api", resource, false, msg.slice(0, 300));
      return { isError: true, content: [{ type: "text", text: `API request failed: ${msg}` }] };
    }
  },
});
