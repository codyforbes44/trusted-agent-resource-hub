import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";
import { loadGrantedServer } from "../remote";
import { wrapUntrustedExternalContent } from "@/lib/remote-content";

export default defineTool({
  name: "pull_conversation",
  title: "Pull conversation",
  description: "Ask a companion remote server (such as Ani) for its recent voice conversation transcript and store it in the hub's Conversations. Needs the server's `ask` tool granted.",
  inputSchema: { server: z.string().min(1).max(80).describe("Server name from list_remote_servers.") },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  handler: async ({ server: name }, ctx) => {
    const s = await resolveAgent(ctx);
    const { server, isToolAllowed } = await loadGrantedServer(s, name, "pull_conversation");
    if (!isToolAllowed("ask")) {
      await log(s, "pull_conversation", name, false, "ask not granted");
      throw new ToolError(`The "ask" tool on "${name}" is not available to this agent.`);
    }
    const { pullConversation } = await import("../../conversations.server");
    try {
      const r = await pullConversation(s.supabase, s.ownerId, server, ctx.signal);
      await log(s, "pull_conversation", name, true, `${r.count} entries`);
      return {
        content: [{ type: "text", text: wrapUntrustedExternalContent(name, `Stored ${r.count} conversation entries.`) }],
        structuredContent: { count: r.count, batch_id: r.batch },
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Pull failed";
      await log(s, "pull_conversation", name, false, msg.slice(0, 300));
      return { isError: true, content: [{ type: "text", text: wrapUntrustedExternalContent(name, `Pull failed: ${msg}`) }] };
    }
  },
});
