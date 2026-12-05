import { z } from "zod";

export const GAME_EVENTS = ["arrived", "greeted", "tour_finished", "flight", "villa_entered", "outfit_changed", "owner_unlocked", "check"] as const;
export const GAME_TABS = ["news", "guestbook", "leila", "replies", "messages"] as const;
export type GameTab = (typeof GAME_TABS)[number];
export const GAME_MAX_PER_HOUR = 600;
export const GAME_POSTS_PER_HOUR = 30;

const name = z.string().trim().max(80).optional().transform((v) => (v ? v : null));
export const codeSchema = z.string().trim().min(8).max(100);

export const momentSchema = z.object({
  k: codeSchema,
  event: z.enum(GAME_EVENTS),
  guest: name,
  scene: name,
  note: z.string().trim().max(500).optional().transform((v) => (v ? v : null)),
});

export const interactionSchema = z.object({
  k: codeSchema,
  who: z.string().trim().min(1).max(80),
  guest: name,
  scene: name,
  said: z.string().trim().min(1).max(2000),
});

export const repliesSchema = z.union([
  z.object({ k: codeSchema, ack: z.coerce.number().int().positive() }),
  z.object({ k: codeSchema, guest: z.string().trim().min(1).max(80), scene: name }),
]);

export const visitorPostSchema = z.object({
  k: codeSchema,
  kind: z.enum(["guestbook", "leila"]),
  author: z.string().trim().min(1).max(60),
  body: z.string().trim().min(1).max(1000),
});

/** URL query → plain object (first value wins). */
export function queryObject(url: string) {
  const out: Record<string, string> = {};
  new URL(url).searchParams.forEach((v, k) => { if (!(k in out)) out[k] = v; });
  return out;
}

export function startTab(tab: string | undefined): GameTab {
  return (GAME_TABS as readonly string[]).includes(tab ?? "") ? (tab as GameTab) : "news";
}

/** Replies the game may pick up: replied, not yet delivered, for this guest (and scene if given). */
export function pickupReplies<T extends { status: string; guest: string | null; scene: string | null }>(rows: T[], guest: string, scene: string | null) {
  const g = guest.toLowerCase();
  return rows.filter((r) => r.status === "replied" && (r.guest ?? "").toLowerCase() === g && (!scene || r.scene === scene));
}

export function gameAddresses(origin: string, code: string) {
  const q = `k=${code}`;
  return {
    moment: (event: string) => `${origin}/api/public/game/moment?${q}&event=${event}&guest=GUEST_NAME&scene=SCENE_NAME`,
    interaction: `${origin}/api/public/game/interaction?${q}&who=CHARACTER_NAME&guest=GUEST_NAME&scene=SCENE_NAME&said=WHAT_THEY_SAID`,
    pickup: `${origin}/api/public/game/replies?${q}&guest=GUEST_NAME`,
    ack: `${origin}/api/public/game/replies?${q}&ack=INTERACTION_ID`,
    panel: `${origin}/game/panel?${q}`,
    check: `${origin}/game/panel/check?${q}`,
  };
}
