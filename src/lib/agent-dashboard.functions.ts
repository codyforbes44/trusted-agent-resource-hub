import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { decryptSecret } from "./crypto.server";
import { getSecretForAgent } from "./secret-rules";

/** Agent dashboard: reveal one granted secret, with the same denylist + grant check as MCP get_secret. */
export const revealMySecret = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ name: z.string().min(1).max(128) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const { data: agent } = await sb
      .from("agents")
      .select("id, name, owner_id, revoked")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!agent || agent.revoked) throw new Error("Only an active agent account can reveal secrets here.");
    const r = await getSecretForAgent(data.name, {
      find: async (n) => (await sb.from("secrets").select("id, ciphertext").eq("name", n).maybeSingle()).data,
      isGranted: async (id) =>
        !!(await sb.from("secret_grants").select("secret_id").eq("agent_id", agent.id).eq("secret_id", id).maybeSingle()).data,
      decrypt: decryptSecret,
      log: async (ok, detail) => {
        await sb.from("activity_log").insert({
          owner_id: agent.owner_id,
          agent_id: agent.id,
          agent_name: agent.name,
          tool: "dashboard: reveal_secret",
          resource: data.name,
          ok,
          detail: detail ?? null,
        });
      },
    });
    if (!r.ok) throw new Error(r.reason === "protected" ? "This secret is protected and never shared with agents." : "This secret isn't granted to you.");
    return { value: r.value };
  });
