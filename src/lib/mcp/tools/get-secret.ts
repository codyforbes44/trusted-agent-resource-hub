import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";
import { decryptSecret } from "../../crypto.server";

export default defineTool({
  name: "get_secret",
  title: "Get secret value",
  description: "Return a secret's value by name, only if the owner granted this agent that secret.",
  inputSchema: { name: z.string().min(1).max(128).describe("Secret name from list_secrets.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ name }, ctx) => {
    const s = await resolveAgent(ctx);
    const { data: secret } = await s.supabase.from("secrets").select("id, name, ciphertext").eq("name", name).maybeSingle();
    const { data: grant } = secret
      ? await s.supabase.from("secret_grants").select("secret_id").eq("agent_id", s.agent.id).eq("secret_id", secret.id).maybeSingle()
      : { data: null };
    if (!secret || !grant) {
      await log(s, "get_secret", name, false, "Not granted");
      throw new ToolError(`Secret "${name}" is not available to this agent.`);
    }
    const value = await decryptSecret(secret.ciphertext);
    await log(s, "get_secret", name, true);
    return { content: [{ type: "text", text: value }] };
  },
});
