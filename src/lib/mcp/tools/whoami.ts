import { defineTool } from "@lovable.dev/mcp-js";
import { resolveAgent, log } from "../agent";

export default defineTool({
  name: "whoami",
  title: "Who am I",
  description: "Return this agent's identity in the hub and the permissions the owner granted it.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    const s = await resolveAgent(ctx);
    const { data: grants } = await s.supabase.from("secret_grants").select("secrets(name)").eq("agent_id", s.agent.id);
    const secretNames = (grants ?? []).map((g) => g.secrets?.name).filter((n): n is string => !!n);
    await log(s, "whoami", null, true);
    const identity = {
      agent_id: s.agent.id,
      name: s.agent.name,
      client_id: s.agent.client_id,
      owner_email: ctx.getUserEmail() ?? null,
      file_access: s.agent.file_access,
      granted_secrets: secretNames,
      connected_since: s.agent.created_at,
    };
    return { content: [{ type: "text", text: JSON.stringify(identity, null, 2) }], structuredContent: { identity } };
  },
});
