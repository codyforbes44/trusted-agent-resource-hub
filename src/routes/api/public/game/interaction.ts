import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/game/interaction")({
  server: {
    handlers: {
      OPTIONS: async () => { const { CORS } = await import("@/lib/game.server"); return new Response(null, { status: 204, headers: CORS }); },
      GET: async ({ request }) => {
        const { interactionSchema, queryObject, GAME_MAX_PER_HOUR } = await import("@/lib/game-rules");
        const { resolveGameCode, gameReply, overHourlyCap, logGame } = await import("@/lib/game.server");
        const p = interactionSchema.safeParse(queryObject(request.url));
        if (!p.success) return gameReply(400, { ok: false, error: "Check k, who and said." });
        const game = await resolveGameCode(p.data.k);
        if (!game) return gameReply(401, { ok: false, error: "Unknown game code." });
        if (await overHourlyCap(game.db, "game_interactions", game.ownerId, GAME_MAX_PER_HOUR)) return gameReply(429, { ok: false, error: "Too many interactions." });
        const { k: _k, ...i } = p.data;
        const { data, error } = await game.db.from("game_interactions").insert({ owner_id: game.ownerId, ...i }).select("id").single();
        if (error || !data) return gameReply(500, { ok: false, error: "Could not store." });
        await logGame(game.db, game.ownerId, "game: interaction", `${i.who}: ${i.said}`).catch(() => {});
        return gameReply(200, { ok: true, id: data.id });
      },
    },
  },
});
