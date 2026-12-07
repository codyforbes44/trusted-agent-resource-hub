import { z } from "zod";

export const GAME_EVENTS = ["arrived", "greeted", "tour_finished", "flight", "villa_entered", "outfit_changed", "owner_unlocked", "check"] as const;
export const GAME_TABS = ["news", "guestbook", "leila", "replies", "messages", "friends", "chat"] as const;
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

// ---- Friends, presence and chat ----
export const GAME_ONLINE_MS = 5 * 60_000;
export const GAME_CHAT_PER_HOUR = 60;
export const GAME_REQUESTS_PER_HOUR = 30;
export const GAME_CHAT_MAX = 500;

/** Case- and space-insensitive key for a visitor name. */
export const nameKey = (n: string) => n.trim().replace(/\s+/g, " ").toLowerCase();

export function isOnline(lastSeen: string | null, now = Date.now()) {
  return !!lastSeen && now - new Date(lastSeen).getTime() <= GAME_ONLINE_MS;
}

type Link = { requester_id: string; addressee_id: string; status: string };
/** The friendship row between two visitors, either direction. */
export function linkBetween<T extends Link>(rows: T[], a: string, b: string) {
  return rows.find((r) => (r.requester_id === a && r.addressee_id === b) || (r.requester_id === b && r.addressee_id === a)) ?? null;
}
/** Only accepted friends may chat. */
export const canChat = (link: Link | null) => link?.status === "accepted";

export type PassCheck = "ok" | "claim" | "in_use" | "blocked";
/** Whether a device's pass may act as a visitor name. */
export function checkPass(visitor: { pass_hash: string | null; blocked: boolean } | null, passHash: string | null): PassCheck {
  if (visitor?.blocked) return "blocked";
  if (!visitor || !visitor.pass_hash) return "claim";
  return passHash && passHash === visitor.pass_hash ? "ok" : "in_use";
}

const guestName = z.string().trim().min(1).max(60);
const pass = z.string().trim().min(20).max(100);
export const socialBase = z.object({ k: codeSchema, guest: guestName, pass });
export const claimSchema = z.object({ k: codeSchema, guest: guestName, pass: pass.optional() });
export const friendActionSchema = socialBase.extend({ target: guestName, action: z.enum(["request", "accept", "decline", "remove"]) });
export const chatSchema = socialBase.extend({ with: guestName });
export const sendChatSchema = chatSchema.extend({ body: z.string().trim().min(1).max(GAME_CHAT_MAX) });
