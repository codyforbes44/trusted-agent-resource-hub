import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { randomToken, sha256Hex } from "@/lib/remote-rules";
import { checkPass, isOnline, linkBetween, nameKey, GAME_CHAT_PER_HOUR, GAME_REQUESTS_PER_HOUR } from "@/lib/game-rules";
import { resolveGameCode } from "@/lib/game.server";

type Db = SupabaseClient<Database>;
type Visitor = { id: string; name: string; pass_hash: string | null; blocked: boolean; last_scene: string | null; last_seen_at: string | null };
const COLS = "id, name, pass_hash, blocked, last_scene, last_seen_at";

async function findVisitor(db: Db, ownerId: string, name: string) {
  const { data } = await db.from("game_visitors").select(COLS).eq("owner_id", ownerId).eq("name_key", nameKey(name)).maybeSingle();
  return data as Visitor | null;
}

/** Presence from game moments (name only, no pass). */
export async function touchVisitor(db: Db, ownerId: string, name: string, scene: string | null) {
  const clean = name.trim().slice(0, 60);
  if (!clean) return;
  const now = new Date().toISOString();
  const v = await findVisitor(db, ownerId, clean);
  if (v) await db.from("game_visitors").update({ last_seen_at: now, ...(scene ? { last_scene: scene } : {}) }).eq("id", v.id);
  else await db.from("game_visitors").insert({ owner_id: ownerId, name: clean, name_key: nameKey(clean), last_scene: scene, last_seen_at: now });
}

/** Claim a name for this device, or confirm the device's pass. */
export async function claimVisitor(k: string, guest: string, pass?: string) {
  const game = await resolveGameCode(k);
  if (!game) return { status: "invalid" as const, pass: null };
  const v = await findVisitor(game.db, game.ownerId, guest);
  const r = checkPass(v, pass ? await sha256Hex(pass) : null);
  if (r !== "claim") return { status: r, pass: null };
  const fresh = randomToken(24);
  const hash = await sha256Hex(fresh);
  if (v) {
    const { data } = await game.db.from("game_visitors").update({ pass_hash: hash }).eq("id", v.id).is("pass_hash", null).select("id");
    if (!data?.length) return { status: "in_use" as const, pass: null };
  } else {
    const { error } = await game.db.from("game_visitors").insert({ owner_id: game.ownerId, name: guest.trim(), name_key: nameKey(guest), pass_hash: hash });
    if (error) return { status: "in_use" as const, pass: null };
  }
  return { status: "ok" as const, pass: fresh };
}

/** Resolve game + the acting visitor; null unless the pass matches. */
async function actor(k: string, guest: string, pass: string) {
  const game = await resolveGameCode(k);
  if (!game) return null;
  const me = await findVisitor(game.db, game.ownerId, guest);
  if (checkPass(me, await sha256Hex(pass)) !== "ok" || !me) return null;
  return { ...game, me };
}

const presence = (v: Visitor) => ({ name: v.name, scene: v.last_scene, lastSeen: v.last_seen_at, online: isOnline(v.last_seen_at) });

export async function socialOverview(k: string, guest: string, pass: string) {
  const a = await actor(k, guest, pass);
  if (!a) return { ok: false as const };
  const { data: links } = await a.db.from("game_friendships").select("id, requester_id, addressee_id, status")
    .eq("owner_id", a.ownerId).or(`requester_id.eq.${a.me.id},addressee_id.eq.${a.me.id}`);
  const rows = (links ?? []).filter((l) => l.status !== "declined");
  const otherIds = rows.map((l) => (l.requester_id === a.me.id ? l.addressee_id : l.requester_id));
  const since = new Date(Date.now() - 5 * 60_000).toISOString();
  const [{ data: others }, { data: around }] = await Promise.all([
    otherIds.length ? a.db.from("game_visitors").select(COLS).in("id", otherIds) : Promise.resolve({ data: [] as Visitor[] }),
    a.db.from("game_visitors").select(COLS).eq("owner_id", a.ownerId).eq("blocked", false).gte("last_seen_at", since).order("last_seen_at", { ascending: false }).limit(50),
  ]);
  const byId = new Map(((others ?? []) as Visitor[]).map((v) => [v.id, v]));
  const pick = (f: (l: (typeof rows)[number]) => boolean) => rows.filter(f).map((l) => byId.get(l.requester_id === a.me.id ? l.addressee_id : l.requester_id)).filter((v): v is Visitor => !!v && !v.blocked).map(presence);
  const friends = pick((l) => l.status === "accepted");
  const incoming = pick((l) => l.status === "pending" && l.addressee_id === a.me.id);
  const outgoing = pick((l) => l.status === "pending" && l.requester_id === a.me.id);
  const linked = new Set([a.me.id, ...otherIds]);
  const nearby = ((around ?? []) as Visitor[]).filter((v) => !linked.has(v.id)).map(presence);
  return { ok: true as const, me: presence(a.me), friends, incoming, outgoing, nearby };
}

async function overCap(db: Db, table: "game_friendships" | "game_chat_messages", col: "requester_id" | "from_id", id: string, cap: number) {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await (db.from(table) as unknown as ReturnType<Db["from"]>).select("id", { count: "exact", head: true }).eq(col, id).gte("created_at", since);
  return (count ?? 0) >= cap;
}

export async function friendAction(k: string, guest: string, pass: string, target: string, action: "request" | "accept" | "decline" | "remove") {
  const a = await actor(k, guest, pass);
  if (!a) return { ok: false, error: "Open the panel from this device's game to use Friends." };
  const t = await findVisitor(a.db, a.ownerId, target);
  if (!t || t.blocked || t.id === a.me.id) return { ok: false, error: "That visitor isn't on the island." };
  const { data: links } = await a.db.from("game_friendships").select("id, requester_id, addressee_id, status").or(`and(requester_id.eq.${a.me.id},addressee_id.eq.${t.id}),and(requester_id.eq.${t.id},addressee_id.eq.${a.me.id})`);
  const link = linkBetween(links ?? [], a.me.id, t.id);
  if (action === "request") {
    if (link?.status === "accepted") return { ok: true, error: null };
    if (link && link.requester_id === t.id && link.status === "pending") {
      await a.db.from("game_friendships").update({ status: "accepted" }).eq("id", link.id); return { ok: true, error: null };
    }
    if (link) return { ok: false, error: "A request is already waiting." };
    if (await overCap(a.db, "game_friendships", "requester_id", a.me.id, GAME_REQUESTS_PER_HOUR)) return { ok: false, error: "Lots of requests right now. Try later." };
    await a.db.from("game_friendships").insert({ owner_id: a.ownerId, requester_id: a.me.id, addressee_id: t.id });
    return { ok: true, error: null };
  }
  if (!link) return { ok: false, error: "No request found." };
  if (action === "accept" || action === "decline") {
    if (link.addressee_id !== a.me.id || link.status !== "pending") return { ok: false, error: "No request to answer." };
    await a.db.from("game_friendships").update({ status: action === "accept" ? "accepted" : "declined" }).eq("id", link.id);
    return { ok: true, error: null };
  }
  await a.db.from("game_friendships").delete().eq("id", link.id);
  return { ok: true, error: null };
}

async function friendPair(k: string, guest: string, pass: string, other: string) {
  const a = await actor(k, guest, pass);
  if (!a) return null;
  const t = await findVisitor(a.db, a.ownerId, other);
  if (!t || t.blocked) return null;
  const { data: links } = await a.db.from("game_friendships").select("requester_id, addressee_id, status").or(`and(requester_id.eq.${a.me.id},addressee_id.eq.${t.id}),and(requester_id.eq.${t.id},addressee_id.eq.${a.me.id})`);
  return linkBetween(links ?? [], a.me.id, t.id)?.status === "accepted" ? { ...a, them: t } : null;
}

export async function chatThread(k: string, guest: string, pass: string, other: string) {
  const p = await friendPair(k, guest, pass, other);
  if (!p) return { ok: false as const, messages: [] };
  const { data } = await p.db.from("game_chat_messages").select("id, from_id, body, created_at")
    .or(`and(from_id.eq.${p.me.id},to_id.eq.${p.them.id}),and(from_id.eq.${p.them.id},to_id.eq.${p.me.id})`)
    .eq("hidden", false).order("created_at", { ascending: false }).limit(100);
  return { ok: true as const, with: presence(p.them), messages: (data ?? []).reverse().map((m) => ({ id: m.id, mine: m.from_id === p.me.id, body: m.body, created_at: m.created_at })) };
}

export async function sendChat(k: string, guest: string, pass: string, other: string, body: string) {
  const p = await friendPair(k, guest, pass, other);
  if (!p) return { ok: false, error: "You can only chat with friends." };
  if (await overCap(p.db, "game_chat_messages", "from_id", p.me.id, GAME_CHAT_PER_HOUR)) return { ok: false, error: "Slow down a little, then try again." };
  const { error } = await p.db.from("game_chat_messages").insert({ owner_id: p.ownerId, from_id: p.me.id, to_id: p.them.id, body });
  return error ? { ok: false, error: "Could not send." } : { ok: true, error: null };
}
