import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";
import { decryptSecret } from "../../crypto.server";
import { getSecretForAgent } from "../../secret-rules";

export default defineTool({
  name: "get_secret",
  title: "Get secret value",
  description: "Return a secret's value by name, only if the owner granted this agent that secret. Some secrets are protected and never shared.",
  inputSchema: { name: z.string().min(1).max(128).describe("Secret name from list_secrets.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ name }, ctx) => {
    const s = await resolveAgent(ctx);
    const r = await getSecretForAgent(name, {
      find: async (n) => (await s.supabase.from("secrets").select("id, ciphertext").eq("name", n).maybeSingle()).data,
      isGranted: async (id) =>
        !!(await s.supabase.from("secret_grants").select("secret_id").eq("agent_id", s.agent.id).eq("secret_id", id).maybeSingle()).data,
      decrypt: decryptSecret,
      log: (ok, detail) => log(s, "get_secret", name, ok, detail),
    });
    if (!r.ok) {
      throw new ToolError(r.reason === "protected" ? `Secret "${name}" is protected and is never shared with agents.` : `Secret "${name}" is not available to this agent.`);
    }
    return { content: [{ type: "text", text: r.value }] };
  },
});
