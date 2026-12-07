import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/game/moment")({
  server: {
    handlers: {
      OPTIONS: async () => { const { CORS } = await import("@/lib/game.server"); return new Response(null, { status: 204, headers: CORS }); },
      GET: async ({ request }) => {
        const { momentSchema, queryObject, GAME_MAX_PER_HOUR } = await import("@/lib/game-rules");
        const { resolveGameCode, gameReply, overHourlyCap, logGame } = await import("@/lib/game.server");
        const p = momentSchema.safeParse(queryObject(request.url));
        if (!p.success) return gameReply(400, { ok: false, error: "Check k, event, guest and scene." });
        const game = await resolveGameCode(p.data.k);
        if (!game) return gameReply(401, { ok: false, error: "Unknown game code." });
        if (await overHourlyCap(game.db, "game_moments", game.ownerId, GAME_MAX_PER_HOUR)) return gameReply(429, { ok: false, error: "Too many moments." });
        const { k: _k, ...m } = p.data;
        const { error } = await game.db.from("game_moments").insert({ owner_id: game.ownerId, ...m, is_check: m.event === "check" });
        if (error) return gameReply(500, { ok: false, error: "Could not store." });
        if (m.guest) { const { touchVisitor } = await import("@/lib/game-social.server"); await touchVisitor(game.db, game.ownerId, m.guest, m.scene).catch(() => {}); }
        if (m.event !== "check") await logGame(game.db, game.ownerId, "game: moment", `${m.event}${m.guest ? ` · ${m.guest}` : ""}${m.scene ? ` · ${m.scene}` : ""}`).catch(() => {});
        return gameReply(200, { ok: true });
      },
    },
  },
});
