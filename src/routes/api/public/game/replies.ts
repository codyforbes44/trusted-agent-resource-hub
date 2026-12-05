import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/game/replies")({
  server: {
    handlers: {
      OPTIONS: async () => { const { CORS } = await import("@/lib/game.server"); return new Response(null, { status: 204, headers: CORS }); },
      GET: async ({ request }) => {
        const { repliesSchema, queryObject, pickupReplies } = await import("@/lib/game-rules");
        const { resolveGameCode, gameReply } = await import("@/lib/game.server");
        const p = repliesSchema.safeParse(queryObject(request.url));
        if (!p.success) return gameReply(400, { ok: false, error: "Send guest=, or ack= with a reply number." });
        const game = await resolveGameCode(p.data.k);
        if (!game) return gameReply(401, { ok: false, error: "Unknown game code." });
        if ("ack" in p.data) {
          await game.db.from("game_interactions").update({ status: "delivered", delivered_at: new Date().toISOString() })
            .eq("owner_id", game.ownerId).eq("id", p.data.ack).eq("status", "replied");
          return gameReply(200, { ok: true });
        }
        const { data } = await game.db.from("game_interactions").select("id, who, guest, scene, reply, status")
          .eq("owner_id", game.ownerId).eq("status", "replied").ilike("guest", p.data.guest).order("id").limit(20);
        const replies = pickupReplies(data ?? [], p.data.guest, p.data.scene).map((r) => ({ id: r.id, who: r.who, scene: r.scene, reply: r.reply }));
        return gameReply(200, { ok: true, replies });
      },
    },
  },
});
