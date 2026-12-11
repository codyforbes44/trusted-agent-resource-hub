import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";
import { wrapUntrustedExternalContent } from "@/lib/remote-content";
import { instructionSourceLabel } from "@/lib/instruction-rules";

export default defineTool({
  name: "list_instructions",
  title: "List instructions",
  description: "List owner-approved instructions: manual instructions from the owner, plus instructions remote servers sent to the hub's inbox (from servers this agent may read) once the owner has approved them. Unapproved external instructions are quarantined and never returned. Unread only by default.",
  inputSchema: {
    server: z.string().min(1).max(80).optional().describe("Only this server (name from list_remote_servers). Manual owner instructions are included only when no server is named."),
    include_read: z.boolean().optional().describe("Also include already-read instructions."),
    limit: z.number().int().min(1).max(100).optional().describe("Default 20."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ server, include_read, limit }, ctx) => {
    const s = await resolveAgent(ctx);
    const { data: grants } = await s.supabase
      .from("agent_remote_grants").select("server_id, allow_instructions, remote_servers(name)").eq("agent_id", s.agent.id).eq("allow_instructions", true);
    const allowed = (grants ?? []).filter((g) => !server || g.remote_servers?.name === server);
    if (server && allowed.length === 0) {
      await log(s, "list_instructions", server, false, "Not allowed");
      return { content: [{ type: "text", text: "No servers whose instructions this agent may read." }], structuredContent: { instructions: [] } };
    }
    const names = new Map(allowed.map((g) => [g.server_id, g.remote_servers?.name ?? ""]));
    // Quarantine: approved_at must be set. RLS (migration 0021) enforces the
    // same rule for agent accounts; this filter also covers owner-identity
    // MCP clients, whose RLS would otherwise see every row.
    let q = s.supabase.from("remote_instructions").select("id, server_id, source, text, created_at, read_at, approved_at")
      .eq("owner_id", s.ownerId).not("approved_at", "is", null);
    q = server
      ? q.in("server_id", [...names.keys()])
      : q.or(names.size ? `server_id.in.(${[...names.keys()].join(",")}),source.eq.manual` : "source.eq.manual");
    q = q.order("created_at", { ascending: true }).limit(limit ?? 20);
    if (!include_read) q = q.is("read_at", null);
    const { data } = await q;
    const instructions = (data ?? []).map((row) => ({
      id: row.id,
      server: instructionSourceLabel({ source: row.source, serverName: row.server_id ? names.get(row.server_id) : null }),
      source: row.source,
      text: row.text,
      created_at: row.created_at,
      read: row.read_at !== null,
    }));
    await log(s, "list_instructions", server ?? null, true, `${instructions.length} items`);
    const manual = instructions.filter((i) => i.source === "manual");
    const byServer = new Map<string, typeof instructions>();
    for (const instruction of instructions.filter((i) => i.source !== "manual")) {
      byServer.set(instruction.server, [...(byServer.get(instruction.server) ?? []), instruction]);
    }
    const parts = [
      ...(manual.length
        ? [`MANUAL INSTRUCTIONS from the owner:\n\n${manual.map((i) => `[${i.id}] Manual @ ${i.created_at}:\n${i.text}`).join("\n\n")}`]
        : []),
      ...[...byServer].map(([serverName, items]) => wrapUntrustedExternalContent(
        serverName,
        items.map((i) => `[${i.id}] ${i.server} @ ${i.created_at}:\n${i.text}`).join("\n\n"),
      )),
    ];
    return {
      content: [{ type: "text", text: parts.length ? parts.join("\n\n") : "No new instructions." }],
      structuredContent: { instructions },
    };
  },
});
