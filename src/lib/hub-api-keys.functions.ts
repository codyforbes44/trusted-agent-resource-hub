import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { expiryFromDays, HUB_KEY_PREFIX, keyDisplayPrefix } from "./hub-api-rules";
import { randomToken, sha256Hex } from "./remote-rules";

/** Create a full-access key; the plain key is returned once and only its hash is stored. */
export const createHubApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ name: z.string().trim().min(1).max(80), days: z.union([z.literal(30), z.literal(90), z.null()]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isOwner } = await context.supabase.rpc("is_owner");
    if (!isOwner) throw new Error("Only the hub owner can create API keys.");
    const key = `${HUB_KEY_PREFIX}${randomToken(32)}`;
    const { error } = await context.supabase.from("hub_api_keys").insert({
      owner_id: context.userId, name: data.name, prefix: keyDisplayPrefix(key), key_hash: await sha256Hex(key), expires_at: expiryFromDays(data.days),
    });
    if (error) throw new Error("Could not create the key.");
    await context.supabase.from("activity_log").insert({ owner_id: context.userId, agent_name: "owner", tool: "api key created", resource: data.name, ok: true });
    return { key };
  });
