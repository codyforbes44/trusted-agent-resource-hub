import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { getGamePanel, postGameVisitor } from "@/lib/game-panel.functions";
import { GAME_TABS, startTab, type GameTab } from "@/lib/game-rules";
import { formatWhen } from "@/lib/when";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { GameSocial } from "@/components/game/GameSocial";

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

export const Route = createFileRoute("/game/panel")({
  validateSearch: (s: Record<string, unknown>): { k?: string | undefined; guest?: string | undefined; tab?: string | undefined; with?: string | undefined } => ({ k: str(s["k"]), guest: str(s["guest"]), tab: str(s["tab"]), with: str(s["with"]) }),
  head: () => ({ meta: [{ title: "Island panel" }, { name: "robots", content: "noindex" }] }),
  component: GamePanel,
});

const LABELS: Record<GameTab, string> = { news: "News", guestbook: "Guestbook", leila: "Leila", replies: "Replies", messages: "Messages", friends: "Friends", chat: "Chat" };

function GamePanel() {
  const { k, guest, tab, with: chatWith } = Route.useSearch();
  const navigate = useNavigate({ from: "/game/panel" });
  const current = startTab(tab);
  const load = useServerFn(getGamePanel);
  const panel = useQuery({ queryKey: ["game-panel", k, guest], enabled: !!k, queryFn: () => load({ data: guest ? { k: k!, guest } : { k: k! } }), refetchInterval: 15_000 });

  if (!k || (panel.data && !panel.data.ok)) {
    return <Shell><p className="text-sm text-muted-foreground">This panel link is missing its game code or is no longer valid.</p></Shell>;
  }
  const d = panel.data?.ok ? panel.data : null;
  return (
    <Shell>
      <nav className="mb-4 flex gap-1 overflow-x-auto rounded-lg bg-muted p-1" aria-label="Panel tabs">
        {GAME_TABS.map((t) => (
          <button key={t} type="button" onClick={() => navigate({ to: ".", search: (p) => ({ ...p, tab: t }), replace: true })}
            className={`shrink-0 grow rounded-md px-2.5 py-2 text-xs font-medium sm:text-sm ${current === t ? "bg-background shadow-sm" : "text-muted-foreground"}`}
            aria-current={current === t ? "page" : undefined}>{LABELS[t]}</button>
        ))}
      </nav>
      {(current === "friends" || current === "chat") ? (
        <GameSocial k={k} guest={guest} view={current} chatWith={chatWith}
          onOpenChat={(n) => navigate({ to: ".", search: (p) => ({ ...p, tab: "chat", with: n }), replace: !n })} />
      ) : !d ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <>
          {current === "news" && <Posts items={d.news} empty="No news yet." />}
          {current === "messages" && <Posts items={d.messages} empty="No messages yet." />}
          {current === "guestbook" && (<><VisitorForm k={k} kind="guestbook" guest={guest} cta="Sign the guestbook" /><Posts items={d.guestbook} empty="Be the first to sign." showAuthor /></>)}
          {current === "leila" && (<><VisitorForm k={k} kind="leila" guest={guest} cta="Ask Leila" note="Leila's answers appear here once she replies." />
            <ul className="space-y-3">{d.leila.length === 0 ? <li className="text-sm text-muted-foreground">No answers yet.</li> : d.leila.map((p) => (
              <li key={p.id} className="rounded-lg border p-3"><p className="text-sm font-medium">{p.author}: {p.body}</p><p className="mt-2 text-sm">Leila: {p.answer}</p></li>))}</ul></>)}
          {current === "replies" && (!guest ? <p className="text-sm text-muted-foreground">Open this panel from the game to see your replies.</p> : (
            <ul className="space-y-3">{d.replies.length === 0 ? <li className="text-sm text-muted-foreground">No replies yet.</li> : d.replies.map((r) => (
              <li key={r.id} className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">You told {r.who}: {r.said}</p><p className="mt-1 text-sm">{r.reply}</p></li>))}</ul>))}
        </>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto min-h-screen max-w-xl px-4 py-5"><h1 className="mb-4 font-semibold">Island panel</h1>{children}</main>;
}

function Posts({ items, empty, showAuthor }: { items: { id: string; author: string | null; body: string; created_at: string }[]; empty: string; showAuthor?: boolean }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return <ul className="space-y-3">{items.map((p) => (
    <li key={p.id} className="rounded-lg border p-3">
      {showAuthor && p.author && <p className="text-sm font-medium">{p.author}</p>}
      <p className="whitespace-pre-wrap text-sm">{p.body}</p>
      <p className="mt-1 text-xs text-muted-foreground">{formatWhen(p.created_at)}</p>
    </li>))}</ul>;
}

function VisitorForm({ k, kind, guest, cta, note }: { k: string; kind: "guestbook" | "leila"; guest?: string | undefined; cta: string; note?: string }) {
  const [author, setAuthor] = useState(guest ?? "");
  const [body, setBody] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const post = useServerFn(postGameVisitor);
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => post({ data: { k, kind, author, body } }),
    onSuccess: (r) => { setMsg(r.ok ? (note ?? "Thanks, it's in.") : r.error); if (r.ok) { setBody(""); void qc.invalidateQueries({ queryKey: ["game-panel"] }); } },
    onError: () => setMsg("Could not send that. Check the name and message."),
  });
  return (
    <form className="mb-5 space-y-2 rounded-lg border p-3" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Input aria-label="Your name" placeholder="Your name" value={author} maxLength={60} onChange={(e) => setAuthor(e.target.value)} required />
      <Textarea aria-label="Message" placeholder={kind === "leila" ? "Your question for Leila" : "Your message"} value={body} maxLength={1000} onChange={(e) => setBody(e.target.value)} required />
      <Button type="submit" className="w-full" disabled={m.isPending}>{cta}</Button>
      {msg && <p className="text-sm text-muted-foreground" role="status">{msg}</p>}
    </form>
  );
}
