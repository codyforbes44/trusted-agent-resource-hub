import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { beginOAuth } from "./remote-oauth.server";
import { randomToken, sha256Hex } from "./remote-rules";

const originSchema = z.string().url().max(300).refine((o) => /^https?:\/\//.test(o) && new URL(o).origin === o, "Invalid origin");

export const startRemoteOAuth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), origin: originSchema }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: s, error } = await context.supabase.from("remote_servers").select("url, auth_type").eq("id", data.id).single();
    if (error || !s) throw new Error("Server not found.");
    if (s.auth_type !== "oauth") throw new Error("This server doesn't use account sign-in.");
    try {
      const r = await beginOAuth(s.url, `${data.origin}/api/public/remote-oauth/callback`);
      await context.supabase.from("remote_servers")
        .update({ oauth_meta: r.oauth_meta, oauth_state_hash: r.oauth_state_hash, oauth_pending: r.oauth_pending })
        .eq("id", data.id);
      return { ok: true as const, authorizeUrl: r.authorizeUrl };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not start sign-in.";
      console.error("remote oauth start failed", message);
      return { ok: false as const, error: message };
    }
  });

export const disconnectRemoteOAuth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("remote_servers")
      .update({ oauth_ciphertext: null, oauth_pending: null, oauth_state_hash: null, oauth_account: null, oauth_connected_at: null, last_status: null })
      .eq("id", data.id);
    if (error) throw new Error("Could not disconnect.");
    return { ok: true };
  });

/** Turn the inbox on (issuing a fresh secret, shown once) or off. */
export const setRemoteInbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), enabled: z.boolean(), origin: originSchema }).parse(d))
  .handler(async ({ data, context }) => {
    if (!data.enabled) {
      const { error } = await context.supabase.from("remote_servers").update({ inbox_enabled: false, inbox_secret_hash: null }).eq("id", data.id);
      if (error) throw new Error("Could not turn the inbox off.");
      return { enabled: false as const };
    }
    const secret = randomToken();
    const { error } = await context.supabase.from("remote_servers")
      .update({ inbox_enabled: true, inbox_secret_hash: await sha256Hex(secret) }).eq("id", data.id);
    if (error) throw new Error("Could not turn the inbox on.");
    return { enabled: true as const, url: `${data.origin}/api/public/inbox/${data.id}`, secret };
  });
