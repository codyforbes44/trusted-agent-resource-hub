import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { codeSchema, visitorPostSchema, GAME_POSTS_PER_HOUR, claimSchema, socialBase, friendActionSchema, chatSchema, sendChatSchema } from "./game-rules";

export const getGamePanel = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ k: codeSchema, guest: z.string().trim().max(80).optional() }).parse(d))
  .handler(async ({ data }) => {
    const { resolveGameCode } = await import("./game.server");
    const game = await resolveGameCode(data.k);
    if (!game) return { ok: false as const };
    const { data: posts } = await game.db.from("game_posts").select("id, kind, author, body, answer, created_at")
      .eq("owner_id", game.ownerId).eq("hidden", false).order("created_at", { ascending: false }).limit(150);
    let replies: { id: number; who: string; said: string; reply: string | null; created_at: string }[] = [];
    if (data.guest) {
      const { data: r } = await game.db.from("game_interactions").select("id, who, guest, said, reply, created_at")
        .eq("owner_id", game.ownerId).in("status", ["replied", "delivered"]).ilike("guest", data.guest).order("id", { ascending: false }).limit(50);
      replies = (r ?? []).filter((x) => (x.guest ?? "").toLowerCase() === data.guest!.toLowerCase());
    }
    const all = posts ?? [];
    return {
      ok: true as const,
      news: all.filter((p) => p.kind === "news"),
      guestbook: all.filter((p) => p.kind === "guestbook"),
      leila: all.filter((p) => p.kind === "leila" && p.answer),
      messages: all.filter((p) => p.kind === "message"),
      replies: replies.map(({ id, who, said, reply, created_at }) => ({ id, who, said, reply, created_at })),
    };
  });

export const postGameVisitor = createServerFn({ method: "POST" })
  .inputValidator((d) => visitorPostSchema.parse(d))
  .handler(async ({ data }) => {
    const { resolveGameCode, overHourlyCap, logGame } = await import("./game.server");
    const game = await resolveGameCode(data.k);
    if (!game) return { ok: false, error: "This panel link is no longer valid." };
    if (await overHourlyCap(game.db, "game_posts", game.ownerId, GAME_POSTS_PER_HOUR)) return { ok: false, error: "Lots of notes right now. Try again later." };
    const { error } = await game.db.from("game_posts").insert({ owner_id: game.ownerId, kind: data.kind, author: data.author, body: data.body });
    if (error) return { ok: false, error: "Could not save that." };
    await logGame(game.db, game.ownerId, `game: ${data.kind}`, `${data.author}: ${data.body}`).catch(() => {});
    return { ok: true, error: null };
  });


export const claimGameVisitor = createServerFn({ method: "POST" })
  .inputValidator((d) => claimSchema.parse(d))
  .handler(async ({ data }) => { const { claimVisitor } = await import("./game-social.server"); return claimVisitor(data.k, data.guest, data.pass); });

export const getGameSocial = createServerFn({ method: "POST" })
  .inputValidator((d) => socialBase.parse(d))
  .handler(async ({ data }) => { const { socialOverview } = await import("./game-social.server"); return socialOverview(data.k, data.guest, data.pass); });

export const gameFriendAction = createServerFn({ method: "POST" })
  .inputValidator((d) => friendActionSchema.parse(d))
  .handler(async ({ data }) => { const { friendAction } = await import("./game-social.server"); return friendAction(data.k, data.guest, data.pass, data.target, data.action); });

export const getGameChat = createServerFn({ method: "POST" })
  .inputValidator((d) => chatSchema.parse(d))
  .handler(async ({ data }) => { const { chatThread } = await import("./game-social.server"); return chatThread(data.k, data.guest, data.pass, data.with); });

export const sendGameChat = createServerFn({ method: "POST" })
  .inputValidator((d) => sendChatSchema.parse(d))
  .handler(async ({ data }) => { const { sendChat } = await import("./game-social.server"); return sendChat(data.k, data.guest, data.pass, data.with, data.body); });
