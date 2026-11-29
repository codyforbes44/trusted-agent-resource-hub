import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";

export default defineTool({
  name: "list_instructions",
  title: "List instructions",
  description: "List instructions that remote servers sent to the hub's inbox, from servers this agent may read. Unread only by default.",
  inputSchema: {
    server: z.string().min(1).max(80).optional().describe("Only this server (name from list_remote_servers)."),
    include_read: z.boolean().optional().describe("Also include already-read instructions."),
    limit: z.number().int().min(1).max(100).optional().describe("Default 20."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ server, include_read, limit }, ctx) => {
    const s = await resolveAgent(ctx);
    const { data: grants } = await s.supabase
      .from("agent_remote_grants").select("server_id, allow_instructions, remote_servers(name)").eq("agent_id", s.agent.id).eq("allow_instructions", true);
    const allowed = (grants ?? []).filter((g) => !server || g.remote_servers?.name === server);
    if (allowed.length === 0) {
      await log(s, "list_instructions", server ?? null, false, "Not allowed");
      return { content: [{ type: "text", text: "No servers whose instructions this agent may read." }], structuredContent: { instructions: [] } };
    }
    const names = new Map(allowed.map((g) => [g.server_id, g.remote_servers?.name ?? ""]));
    let q = s.supabase.from("remote_instructions").select("id, server_id, text, created_at, read_at")
      .in("server_id", [...names.keys()]).order("created_at", { ascending: true }).limit(limit ?? 20);
    if (!include_read) q = q.is("read_at", null);
    const { data } = await q;
    const instructions = (data ?? []).map((r) => ({ id: r.id, server: names.get(r.server_id) ?? "", text: r.text, created_at: r.created_at, read: r.read_at !== null }));
    await log(s, "list_instructions", server ?? null, true, `${instructions.length} items`);
    return {
      content: [{ type: "text", text: instructions.length ? instructions.map((i) => `[${i.id}] ${i.server} @ ${i.created_at}:\n${i.text}`).join("\n\n") : "No new instructions." }],
      structuredContent: { instructions },
    };
  },
});
