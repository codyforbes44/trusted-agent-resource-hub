import { defineTool } from "@lovable.dev/mcp-js";
import { resolveAgent, log } from "../agent";

export default defineTool({
  name: "list_secrets",
  title: "List secrets",
  description: "List the names of secrets the owner granted to this agent (values are not included).",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    const s = await resolveAgent(ctx);
    const { data } = await s.supabase
      .from("secret_grants")
      .select("secrets(name, description)")
      .eq("agent_id", s.agent.id);
    const secrets = (data ?? [])
      .map((g) => g.secrets)
      .filter((x): x is { name: string; description: string | null } => !!x)
      .map((x) => ({ name: x.name, description: x.description }));
    await log(s, "list_secrets", null, true, `${secrets.length} granted`);
    return {
      content: [{ type: "text", text: secrets.length ? secrets.map((x) => x.name + (x.description ? ` — ${x.description}` : "")).join("\n") : "No secrets granted to this agent." }],
      structuredContent: { secrets },
    };
  },
});
