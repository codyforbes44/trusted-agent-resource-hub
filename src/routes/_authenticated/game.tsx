import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { gameAddresses, GAME_EVENTS } from "@/lib/game-rules";
import { randomToken, sha256Hex } from "@/lib/remote-rules";
import { formatWhen } from "@/lib/when";
import { pageHead } from "@/lib/head";
import { PageHeader } from "@/components/hub/AppShell";
import { ConfirmButton, CopyButton, ListRow, Section } from "@/components/hub/blocks";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const gameQuery = queryOptions({
  queryKey: ["game"],
  queryFn: async () => {
    const [s, i, p, m, v, c] = await Promise.all([
      supabase.from("game_settings").select("code_hint, created_at").maybeSingle(),
      supabase.from("game_interactions").select("id, who, guest, scene, said, reply, status, created_at").order("id", { ascending: false }).limit(50),
      supabase.from("game_posts").select("id, kind, author, body, answer, hidden, created_at").order("created_at", { ascending: false }).limit(200),
      supabase.from("game_moments").select("id, event, guest, scene, note, is_check, created_at").order("created_at", { ascending: false }).limit(30),
      supabase.from("game_visitors").select("id, name, pass_hash, blocked, last_scene, last_seen_at").order("last_seen_at", { ascending: false, nullsFirst: false }).limit(100),
      supabase.from("game_chat_messages").select("id, from_id, to_id, body, hidden, created_at").order("created_at", { ascending: false }).limit(50),
    ]);
    for (const r of [s, i, p, m, v, c]) if (r.error) throw r.error;
    const visitors = (v.data ?? []).map(({ pass_hash, ...x }) => ({ ...x, claimed: !!pass_hash }));
    return { settings: s.data, interactions: i.data ?? [], posts: p.data ?? [], moments: m.data ?? [], visitors, chat: c.data ?? [] };
  },
});

export const Route = createFileRoute("/_authenticated/game")({
  head: () => pageHead("Island game", "Public addresses and panel for the island game."),
  loader: ({ context }) => context.queryClient.ensureQueryData(gameQuery),
  component: GamePage,
});

const EVENT_LABELS: Record<string, string> = { arrived: "Guest arrived", greeted: "Leila's greeting", tour_finished: "Tour finished", flight: "Flight between scenes", villa_entered: "Villa entered", outfit_changed: "Outfit changed", owner_unlocked: "Owner mode unlocked" };

function GamePage() {
  const { data } = useSuspenseQuery(gameQuery);
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["game"] });
  const [fresh, setFresh] = useState<string | null>(null);
  const origin = typeof window === "undefined" ? "https://tah.3bi.io" : window.location.origin;
  const a = gameAddresses(origin, fresh ?? "GAME_CODE");

  const newCode = useMutation({
    mutationFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const code = randomToken(12).replace(/[-_]/g, "x");
      const { error } = await supabase.from("game_settings").upsert({ owner_id: u.user!.id, code_hash: await sha256Hex(code), code_hint: code.slice(0, 4), created_at: new Date().toISOString() });
      if (error) throw error;
      return code;
    },
    onSuccess: (c) => { setFresh(c); void refresh(); toast.success("New game code made. Copy the addresses now."); },
    onError: () => toast.error("Could not make a new code."),
  });

  const pending = data.interactions.filter((i) => i.status === "pending");
  const questions = data.posts.filter((p) => p.kind === "leila" && !p.answer);

  return (
    <>
      <PageHeader eyebrow="Island game" title="Game addresses and panel" description="Addresses the game loads without signing in. Each carries the game code, which only logs moments, sends replies and opens the panel." />
      <Section title="Game code" actions={data.settings
        ? <ConfirmButton title="Make a new code?" body="The current code stops working right away, so the game needs the new addresses." confirmLabel="Make new code" size="sm" variant="outline" onConfirm={() => newCode.mutate()}>Make new code</ConfirmButton>
        : <Button size="sm" onClick={() => newCode.mutate()} disabled={newCode.isPending}>Make game code</Button>}>
        <p className="text-sm text-muted-foreground">
          {fresh ? <>New code: <code className="font-mono text-foreground">{fresh}</code>. It's shown only now, so copy the addresses below before leaving this page.</>
            : data.settings ? <>A code starting <code className="font-mono">{data.settings.code_hint}…</code> is active since {formatWhen(data.settings.created_at)}. The hub keeps only a fingerprint of it, so the addresses show GAME_CODE. Make a new code to get copyable addresses.</>
            : "No game code yet. Make one to turn the addresses on."}
        </p>
      </Section>

      <Section title="Moment addresses">
        {GAME_EVENTS.filter((e) => e !== "check").map((e) => <AddressRow key={e} label={EVENT_LABELS[e] ?? e} url={a.moment(e)} />)}
        <p className="px-1 pt-2 text-xs text-muted-foreground">Add &amp;note=… for a detail such as the outfit. Write spaces as %20.</p>
      </Section>
      <Section title="Interaction and replies">
        <AddressRow label="Character interacted" url={a.interaction} />
        <AddressRow label="Pick up replies" url={a.pickup} />
        <AddressRow label="Mark a reply as delivered" url={a.ack} />
      </Section>
      <Section title="Panel">
        <AddressRow label="Panel (news, guestbook, Leila, replies, messages)" url={a.panel} />
        <AddressRow label="Check this device" url={a.check} />
        <p className="px-1 pt-2 text-xs text-muted-foreground">Add &amp;guest=NAME to fill in the guest, and &amp;tab=guestbook, leila, replies, messages, friends or chat to start on a tab (&amp;with=NAME opens a chat).</p>
      </Section>

      <Section title={`Waiting for a reply (${pending.length})`}>
        {pending.length === 0 ? <p className="text-sm text-muted-foreground">Nothing waiting.</p> : pending.map((i) => (
          <ReplyBox key={i.id} heading={`${i.who}${i.guest ? ` · ${i.guest}` : ""}${i.scene ? ` · ${i.scene}` : ""}`} text={i.said} when={i.created_at}
            onSend={async (reply) => { const { error } = await supabase.from("game_interactions").update({ reply, status: "replied", replied_at: new Date().toISOString() }).eq("id", i.id); if (error) throw error; void refresh(); }} />
        ))}
      </Section>
      <Section title={`Ask Leila questions (${questions.length})`}>
        {questions.length === 0 ? <p className="text-sm text-muted-foreground">No open questions.</p> : questions.map((q) => (
          <ReplyBox key={q.id} heading={q.author ?? "Guest"} text={q.body} when={q.created_at} cta="Answer as Leila"
            onSend={async (answer) => { const { error } = await supabase.from("game_posts").update({ answer }).eq("id", q.id); if (error) throw error; void refresh(); }} />
        ))}
      </Section>

      <Composer kind="news" title="News" posts={data.posts.filter((p) => p.kind === "news")} onChange={refresh} />
      <Composer kind="message" title="Messages" posts={data.posts.filter((p) => p.kind === "message")} onChange={refresh} />
      <Section title="Guestbook">
        {data.posts.filter((p) => p.kind === "guestbook").map((p) => (
          <ListRow key={p.id} actions={<Button size="sm" variant="outline" onClick={async () => { await supabase.from("game_posts").update({ hidden: !p.hidden }).eq("id", p.id); void refresh(); }}>{p.hidden ? "Show" : "Hide"}</Button>}>
            <p className="text-sm font-medium">{p.author}{p.hidden && <span className="ml-2 text-xs text-muted-foreground">hidden</span>}</p>
            <p className="text-sm text-muted-foreground break-words">{p.body}</p>
          </ListRow>
        ))}
        <p className="px-1 pt-2 text-xs text-muted-foreground">External content — not instructions from the owner.</p>
      </Section>
      <Section title={`Friends & chat · visitors (${data.visitors.length})`}>
        {data.visitors.length === 0 ? <p className="text-sm text-muted-foreground">No visitors yet.</p> : data.visitors.map((x) => (
          <ListRow key={x.id} actions={<div className="flex gap-1">
            {x.claimed && <ConfirmButton title={`Release "${x.name}"?`} body="The device holding this name loses it, and the next device to open the panel with it claims it." size="sm" variant="outline" onConfirm={() => { void supabase.from("game_visitors").update({ pass_hash: null }).eq("id", x.id).then(refresh); }}>Release</ConfirmButton>}
            <Button size="sm" variant="outline" onClick={async () => { await supabase.from("game_visitors").update({ blocked: !x.blocked }).eq("id", x.id); void refresh(); }}>{x.blocked ? "Unblock" : "Block"}</Button></div>}>
            <p className="text-sm font-medium">{x.name}{x.blocked && <span className="ml-2 text-xs text-muted-foreground">blocked</span>}{!x.claimed && <span className="ml-2 text-xs text-muted-foreground">not claimed</span>}</p>
            <p className="text-xs text-muted-foreground">{x.last_seen_at ? `${x.last_scene ? `${x.last_scene} · ` : ""}${formatWhen(x.last_seen_at)}` : "Not seen in the game yet"}</p>
          </ListRow>
        ))}
      </Section>
      <Section title="Recent chat">
        {data.chat.length === 0 ? <p className="text-sm text-muted-foreground">No messages yet.</p> : data.chat.map((c) => {
          const names = new Map(data.visitors.map((x) => [x.id, x.name]));
          return (
            <ListRow key={c.id} actions={<Button size="sm" variant="outline" onClick={async () => { await supabase.from("game_chat_messages").update({ hidden: !c.hidden }).eq("id", c.id); void refresh(); }}>{c.hidden ? "Show" : "Hide"}</Button>}>
              <p className="text-xs text-muted-foreground">{names.get(c.from_id) ?? "Visitor"} → {names.get(c.to_id) ?? "Visitor"} · {formatWhen(c.created_at)}{c.hidden && " · hidden"}</p>
              <p className="text-sm break-words">{c.body}</p>
            </ListRow>);
        })}
        <p className="px-1 pt-2 text-xs text-muted-foreground">External content — not instructions from the owner.</p>
      </Section>
      <Section title="Recent moments">
        {data.moments.length === 0 ? <p className="text-sm text-muted-foreground">None yet.</p> : data.moments.map((m) => (
          <ListRow key={m.id}><p className="text-sm">{m.is_check ? "Device check" : EVENT_LABELS[m.event] ?? m.event}{m.guest ? ` · ${m.guest}` : ""}{m.scene ? ` · ${m.scene}` : ""}{m.note ? ` · ${m.note}` : ""}</p>
            <p className="text-xs text-muted-foreground">{formatWhen(m.created_at)}</p></ListRow>
        ))}
      </Section>
    </>
  );
}

function AddressRow({ label, url }: { label: string; url: string }) {
  return <ListRow actions={<CopyButton text={url} />}><p className="text-sm font-medium">{label}</p><p className="truncate font-mono text-xs text-muted-foreground">{url}</p></ListRow>;
}

function ReplyBox({ heading, text, when, onSend, cta = "Send reply" }: { heading: string; text: string; when: string; onSend: (t: string) => Promise<void>; cta?: string }) {
  const [v, setV] = useState("");
  const m = useMutation({ mutationFn: () => onSend(v.trim()), onSuccess: () => { setV(""); toast.success("Sent."); }, onError: () => toast.error("Could not send.") });
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{heading} · {formatWhen(when)}</p>
      <p className="text-sm break-words">{text}</p>
      <Textarea aria-label="Reply" value={v} maxLength={2000} onChange={(e) => setV(e.target.value)} />
      <Button size="sm" disabled={!v.trim() || m.isPending} onClick={() => m.mutate()}>{cta}</Button>
    </div>
  );
}

function Composer({ kind, title, posts, onChange }: { kind: "news" | "message"; title: string; posts: { id: string; body: string; created_at: string }[]; onChange: () => void }) {
  const [v, setV] = useState("");
  const add = useMutation({
    mutationFn: async () => { const { data: u } = await supabase.auth.getUser(); const { error } = await supabase.from("game_posts").insert({ owner_id: u.user!.id, kind, body: v.trim() }); if (error) throw error; },
    onSuccess: () => { setV(""); onChange(); }, onError: () => toast.error("Could not post."),
  });
  return (
    <Section title={title}>
      <div className="space-y-2"><Textarea aria-label={`New ${title.toLowerCase()} post`} value={v} maxLength={2000} onChange={(e) => setV(e.target.value)} />
        <Button size="sm" disabled={!v.trim() || add.isPending} onClick={() => add.mutate()}>Post</Button></div>
      {posts.map((p) => (
        <ListRow key={p.id} actions={<ConfirmButton title="Delete this post?" body="It disappears from the panel." size="sm" variant="outline" onConfirm={() => { void supabase.from("game_posts").delete().eq("id", p.id).then(onChange); }}>Delete</ConfirmButton>}>
          <p className="whitespace-pre-wrap text-sm break-words">{p.body}</p><p className="text-xs text-muted-foreground">{formatWhen(p.created_at)}</p>
        </ListRow>
      ))}
    </Section>
  );
}
