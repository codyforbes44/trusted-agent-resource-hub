import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const reply = (status: number, body: string) => new Response(body, { status, headers: { "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/public/inbox/$serverId")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { bearerFrom, hashesMatch, sha256Hex, INBOX_MAX_CHARS, INBOX_MAX_PER_HOUR } = await import("@/lib/remote-rules");
        if (!z.string().uuid().safeParse(params.serverId).success) return reply(404, "Not found");
        const token = bearerFrom(request.headers.get("authorization"));
        if (!token || token.length > 200) return reply(401, "Unauthorized");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: s } = await supabaseAdmin
          .from("remote_servers").select("id, owner_id, name, inbox_enabled, inbox_secret_hash").eq("id", params.serverId).maybeSingle();
        if (!s || !s.inbox_enabled || !s.inbox_secret_hash || !hashesMatch(await sha256Hex(token), s.inbox_secret_hash)) return reply(401, "Unauthorized");
        const raw = await request.text();
        if (raw.length > INBOX_MAX_CHARS + 1000) return reply(413, "Too large");
        let body: unknown;
        try { body = JSON.parse(raw); } catch { return reply(400, "Send JSON: {\"text\": \"...\"}"); }
        const parsed = z.object({ text: z.string().trim().min(1).max(INBOX_MAX_CHARS) }).safeParse(body);
        if (!parsed.success) return reply(400, "Send JSON: {\"text\": \"...\"}");
        const since = new Date(Date.now() - 3600_000).toISOString();
        const { count } = await supabaseAdmin.from("remote_instructions").select("id", { count: "exact", head: true }).eq("server_id", s.id).gte("created_at", since);
        if ((count ?? 0) >= INBOX_MAX_PER_HOUR) return reply(429, "Too many messages");
        const { externalInstructionDefaults } = await import("@/lib/instruction-rules");
        // Quarantined: no agent sees this until the owner approves it.
        const { error } = await supabaseAdmin.from("remote_instructions").insert({ owner_id: s.owner_id, server_id: s.id, text: parsed.data.text, ...externalInstructionDefaults() });
        if (error) return reply(500, "Could not store");
        const { storeTranscript, saveInboxFile } = await import("@/lib/conversations.server");
        await storeTranscript(supabaseAdmin, s.owner_id, s.id, parsed.data.text, "inbox", s.name.slice(0, 40)).catch((e) => console.error("inbox transcript", e));
        await saveInboxFile(supabaseAdmin, s.owner_id, s.name, parsed.data.text).catch((e) => console.error("inbox file", e));
        return reply(200, "ok");
      },
    },
  },
});
