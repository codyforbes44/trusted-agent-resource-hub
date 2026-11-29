import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const page = (ok: boolean, msg: string) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>Sign-in</title><body style="font-family:system-ui;background:#0b0f14;color:#e6edf3;display:grid;place-items:center;height:100vh;margin:0"><p>${msg.replace(/[<>&]/g, "")}</p><script>try{window.opener&&window.opener.postMessage({type:"remote-oauth-done",ok:${ok}},window.location.origin)}catch(e){}setTimeout(function(){window.close()},${ok ? 800 : 4000})</script></body>`,
    { status: ok ? 200 : 400, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );

export const Route = createFileRoute("/api/public/remote-oauth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const q = Object.fromEntries(new URL(request.url).searchParams);
        const parsed = z.object({ state: z.string().min(16).max(200), code: z.string().min(1).max(4000).optional(), error: z.string().max(200).optional() }).safeParse(q);
        if (!parsed.success) return page(false, "Invalid sign-in response.");
        const { sha256Hex } = await import("@/lib/remote-rules");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: s } = await supabaseAdmin
          .from("remote_servers").select("id, oauth_meta, oauth_pending")
          .eq("oauth_state_hash", await sha256Hex(parsed.data.state)).maybeSingle();
        if (!s || !s.oauth_pending || !s.oauth_meta) return page(false, "This sign-in link is no longer valid. Try Connect again.");
        // Single use: clear pending state before anything else.
        await supabaseAdmin.from("remote_servers").update({ oauth_pending: null, oauth_state_hash: null }).eq("id", s.id);
        if (parsed.data.error || !parsed.data.code) return page(false, "Sign-in was cancelled or refused.");
        try {
          const { finishOAuth } = await import("@/lib/remote-oauth.server");
          const cipher = await finishOAuth(s.oauth_meta as never, s.oauth_pending, parsed.data.code);
          await supabaseAdmin.from("remote_servers")
            .update({ oauth_ciphertext: cipher, oauth_connected_at: new Date().toISOString(), last_status: null, last_error: null })
            .eq("id", s.id);
          return page(true, "Connected. You can close this window.");
        } catch (e) {
          console.error("remote oauth callback failed", e instanceof Error ? e.message : e);
          return page(false, "Sign-in could not be completed. Try again.");
        }
      },
    },
  },
});
