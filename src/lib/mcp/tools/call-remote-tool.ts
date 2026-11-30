import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";
import { loadGrantedServer } from "../remote";
import { injectFiles, saveResult } from "../file-forward";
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
      .describe("Stored files to send: each puts a file (name or id from list_files) into the named argument. Files up to 2 MB arrive inline (text, or { name, mimeType, base64 }); larger ones (up to 50 MB) arrive as { name, mimeType, sizeBytes, url, expiresAt } with a 10-minute download link. Needs the owner's permission."),
    save_result_as: z.string().min(1).max(200).regex(/^[^/\\]+$/, "No slashes in file names.").optional()
      .describe("Also save the remote result as a new stored file with this name (needs read-and-write file access)."),
    save_folder: z.string().max(200).optional().describe("Folder for the saved result; omit for root."),
  },
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  handler: async ({ server: serverName, tool, arguments: args, files, save_result_as, save_folder }, ctx) => {
    const s = await resolveAgent(ctx);
    const { server, allowFiles, isToolAllowed } = await loadGrantedServer(s, serverName, "call_remote_tool");
    const resource = `${serverName}/${tool}`;
    if (server.kind === "rest") throw new ToolError(`"${serverName}" is an API, not an MCP server. Use call_external_api.`);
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
      const text = r.text || "(empty result)";
      if ((tool === "ask" || tool === "say") && !r.isError) {
        // Keep what agents exchange with a companion in Conversations.
        const said = typeof callArgs["text"] === "string" ? callArgs["text"] : JSON.stringify(callArgs);
        const { storeTranscript } = await import("../../conversations.server");
        await storeTranscript(s.supabase, s.ownerId, server.id, `${s.agent.name.replace(/[^\w .'-]/g, "").slice(0, 40) || "Agent"}: ${said}`, "relay").catch(() => null);
        if (tool === "ask" && r.text) await storeTranscript(s.supabase, s.ownerId, server.id, r.text, "relay", serverName.slice(0, 40)).catch(() => null);
      }
      if (save_result_as && !r.isError) {
        const id = await saveResult(s, resource, save_result_as, r.text, save_folder);
        return { content: [{ type: "text", text }, { type: "text", text: `Saved as ${save_result_as} (id ${id}).` }], structuredContent: { saved_file_id: id } };
      }
      return { isError: r.isError, content: [{ type: "text", text }] };
    } catch (e) {
      if (e instanceof ToolError) throw e;
      const msg = e instanceof Error ? e.message : "Connection failed";
      await log(s, "call_remote_tool", resource, false, `${Date.now() - started} ms · ${msg.slice(0, 300)}`);
      return { isError: true, content: [{ type: "text", text: `Remote call failed: ${msg}` }] };
    }
  },
});
