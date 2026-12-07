import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { claimGameVisitor, gameFriendAction, getGameChat, getGameSocial, sendGameChat } from "@/lib/game-panel.functions";
import { nameKey, GAME_CHAT_MAX } from "@/lib/game-rules";
import { formatWhen } from "@/lib/when";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Person = { name: string; scene: string | null; lastSeen: string | null; online: boolean };
type PassState = { status: "loading" | "ok" | "in_use" | "blocked" | "invalid"; pass: string | null };

const storeKey = (k: string, guest: string) => `cove-pass:${k.slice(0, 6)}:${nameKey(guest)}`;

/** Claim (or reuse) this device's private pass for a visitor name. */
function useVisitorPass(k: string, guest: string): PassState {
  const claim = useServerFn(claimGameVisitor);
  const [state, setState] = useState<PassState>({ status: "loading", pass: null });
  useEffect(() => {
    let live = true;
    const saved = window.localStorage.getItem(storeKey(k, guest)) ?? undefined;
    void claim({ data: saved ? { k, guest, pass: saved } : { k, guest } }).then((r) => {
      if (!live) return;
      if (r.status === "ok") {
        const pass = r.pass ?? saved ?? null;
        if (r.pass) window.localStorage.setItem(storeKey(k, guest), r.pass);
        setState({ status: "ok", pass });
      } else setState({ status: r.status, pass: null });
    }).catch(() => { if (live) setState({ status: "invalid", pass: null }); });
    return () => { live = false; };
  }, [k, guest, claim]);
  return state;
}

function where(p: Person) {
  if (p.online) return p.scene ? `On the island · ${p.scene}` : "On the island now";
  return p.lastSeen ? `Last seen ${p.scene ? `at ${p.scene} ` : ""}${formatWhen(p.lastSeen)}` : "Not seen yet";
}

export function GameSocial({ k, guest, view, chatWith, onOpenChat }: { k: string; guest?: string | undefined; view: "friends" | "chat"; chatWith?: string | undefined; onOpenChat: (name: string | undefined) => void }) {
  if (!guest) return <p className="text-sm text-muted-foreground">Open this panel from the game so it knows who you are.</p>;
  return <Gate k={k} guest={guest} view={view} chatWith={chatWith} onOpenChat={onOpenChat} />;
}

function Gate({ k, guest, view, chatWith, onOpenChat }: { k: string; guest: string; view: "friends" | "chat"; chatWith?: string | undefined; onOpenChat: (name: string | undefined) => void }) {
  const p = useVisitorPass(k, guest);
  if (p.status === "loading") return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (p.status === "in_use") return <p className="text-sm text-muted-foreground">The name "{guest}" is in use on another device. Ask the island owner to release it.</p>;
  if (p.status === "blocked") return <p className="text-sm text-muted-foreground">Friends and chat aren't available for this name.</p>;
  if (p.status !== "ok" || !p.pass) return <p className="text-sm text-muted-foreground">Friends couldn't load. Try again later.</p>;
  return view === "friends" || !chatWith
    ? <Friends k={k} guest={guest} pass={p.pass} onOpenChat={onOpenChat} chatPicker={view === "chat"} />
    : <Chat k={k} guest={guest} pass={p.pass} other={chatWith} onBack={() => onOpenChat(undefined)} />;
}

function Friends({ k, guest, pass, onOpenChat, chatPicker }: { k: string; guest: string; pass: string; onOpenChat: (n: string) => void; chatPicker: boolean }) {
  const load = useServerFn(getGameSocial);
  const act = useServerFn(gameFriendAction);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["game-social", k, guest], queryFn: () => load({ data: { k, guest, pass } }), refetchInterval: 10_000 });
  const [msg, setMsg] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: (v: { target: string; action: "request" | "accept" | "decline" | "remove" }) => act({ data: { k, guest, pass, ...v } }),
    onSuccess: (r) => { setMsg(r.ok ? null : r.error); void qc.invalidateQueries({ queryKey: ["game-social"] }); },
    onError: () => setMsg("Could not do that."),
  });
  const d = q.data?.ok ? q.data : null;
  if (!d) return <p className="text-sm text-muted-foreground">{q.data && !q.data.ok ? "Friends couldn't load." : "Loading…"}</p>;
  const row = (p: Person, actions: React.ReactNode) => (
    <li key={p.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border p-3">
      <div className="min-w-0"><p className="truncate text-sm font-medium"><span className={`mr-2 inline-block size-2 rounded-full ${p.online ? "bg-emerald-500" : "bg-muted-foreground/40"}`} aria-hidden />{p.name}</p>
        <p className="truncate text-xs text-muted-foreground">{where(p)}</p></div>
      <div className="flex shrink-0 gap-1">{actions}</div>
    </li>);
  const btn = (label: string, target: string, action: "request" | "accept" | "decline" | "remove", variant: "default" | "outline" = "outline") =>
    <Button size="sm" variant={variant} disabled={m.isPending} onClick={() => m.mutate({ target, action })}>{label}</Button>;
  return (
    <div className="space-y-5">
      {msg && <p className="text-sm text-muted-foreground" role="status">{msg}</p>}
      {!chatPicker && d.incoming.length > 0 && <section><h2 className="mb-2 text-sm font-semibold">Friend requests</h2>
        <ul className="space-y-2">{d.incoming.map((p) => row(p, <>{btn("Accept", p.name, "accept", "default")}{btn("Decline", p.name, "decline")}</>))}</ul></section>}
      <section><h2 className="mb-2 text-sm font-semibold">{chatPicker ? "Chat with a friend" : `Friends (${d.friends.length})`}</h2>
        {d.friends.length === 0 ? <p className="text-sm text-muted-foreground">No friends yet. Add someone who's on the island.</p> :
          <ul className="space-y-2">{d.friends.map((p) => row(p, <><Button size="sm" onClick={() => onOpenChat(p.name)}>Chat</Button>{!chatPicker && btn("Remove", p.name, "remove")}</>))}</ul>}</section>
      {!chatPicker && d.outgoing.length > 0 && <section><h2 className="mb-2 text-sm font-semibold">Waiting for them</h2>
        <ul className="space-y-2">{d.outgoing.map((p) => row(p, btn("Cancel", p.name, "remove")))}</ul></section>}
      {!chatPicker && <section><h2 className="mb-2 text-sm font-semibold">On the island now</h2>
        {d.nearby.length === 0 ? <p className="text-sm text-muted-foreground">Nobody else right now.</p> :
          <ul className="space-y-2">{d.nearby.map((p) => row(p, btn("Add friend", p.name, "request", "default")))}</ul>}</section>}
      <p className="text-xs text-muted-foreground">You're {d.me.name}. Names and messages come from other visitors.</p>
    </div>
  );
}

function Chat({ k, guest, pass, other, onBack }: { k: string; guest: string; pass: string; other: string; onBack: () => void }) {
  const load = useServerFn(getGameChat);
  const send = useServerFn(sendGameChat);
  const qc = useQueryClient();
  const key = ["game-chat", k, guest, nameKey(other)];
  const q = useQuery({ queryKey: key, queryFn: () => load({ data: { k, guest, pass, with: other } }), refetchInterval: 4_000 });
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const count = q.data?.messages.length ?? 0;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [count]);
  const m = useMutation({
    mutationFn: () => send({ data: { k, guest, pass, with: other, body: text } }),
    onSuccess: (r) => { setMsg(r.ok ? null : r.error); if (r.ok) setText(""); void qc.invalidateQueries({ queryKey: key }); },
    onError: () => setMsg("Could not send."),
  });
  const d = q.data;
  return (
    <div className="flex min-h-[60vh] flex-col">
      <div className="mb-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
        <Button size="sm" variant="outline" onClick={onBack}>Back</Button>
        <div className="min-w-0"><p className="truncate text-sm font-semibold">{other}</p>{d?.ok && <p className="truncate text-xs text-muted-foreground">{where(d.with)}</p>}</div>
      </div>
      {d && !d.ok ? <p className="text-sm text-muted-foreground">You can chat once you're both friends.</p> : (
        <>
          <ul className="flex-1 space-y-2 overflow-y-auto">
            {!d ? <li className="text-sm text-muted-foreground">Loading…</li> : d.messages.length === 0 ? <li className="text-sm text-muted-foreground">Say hello.</li> : d.messages.map((x) => (
              <li key={x.id} className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm break-words ${x.mine ? "ml-auto bg-primary text-primary-foreground" : "bg-muted"}`}>
                <p className="whitespace-pre-wrap">{x.body}</p><p className={`mt-0.5 text-[10px] ${x.mine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>{formatWhen(x.created_at)}</p>
              </li>))}
            <div ref={end} />
          </ul>
          <form className="sticky bottom-0 mt-3 flex gap-2 bg-background py-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) m.mutate(); }}>
            <Input aria-label="Message" placeholder={`Message ${other}`} value={text} maxLength={GAME_CHAT_MAX} onChange={(e) => setText(e.target.value)} />
            <Button type="submit" disabled={!text.trim() || m.isPending}>Send</Button>
          </form>
          {msg && <p className="text-sm text-muted-foreground" role="status">{msg}</p>}
        </>
      )}
    </div>
  );
}
