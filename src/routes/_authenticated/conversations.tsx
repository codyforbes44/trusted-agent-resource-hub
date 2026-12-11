import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { LoadMore } from "@/components/hub/blocks";
import { useWebMCP } from "use-webmcp-tool";
import { Download, FileDown, MessagesSquare, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { conversationsQuery, remoteServersQuery, type ConversationRow } from "@/lib/hub-queries";
import { pullConversationNow } from "@/lib/conversations.functions";
import { mergeSearch } from "@/lib/search";
import { pageHead } from "@/lib/head";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";
import { PageHeader, EmptyState } from "@/components/hub/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EXTERNAL_CONTENT_NOTE, remoteContentFileDefaults } from "@/lib/remote-content";

export const Route = createFileRoute("/_authenticated/conversations")({
  validateSearch: (s: Record<string, unknown>): { q?: string } => (typeof s["q"] === "string" && s["q"] ? { q: s["q"] } : {}),
  head: () => pageHead("Conversations", "Voice conversations with your companions, saved as text."),
  loader: async ({ context }) => {
    await Promise.all([context.queryClient.ensureQueryData(conversationsQuery), context.queryClient.ensureQueryData(remoteServersQuery)]);
  },
  component: ConversationsPage,
});

const SOURCE_LABEL: Record<string, string> = { inbox: "Pushed by Ani", pull: "Pulled", relay: "Via agent" };
const dayOf = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function toMarkdown(day: string, rows: ConversationRow[]) {
  return `# Conversation — ${day}\n\n` + rows.map((r) => `**${r.speaker}** (${timeOf(r.spoken_at)}): ${r.text}`).join("\n\n") + "\n";
}

function ConversationsPage() {
  const { data } = useSuspenseQuery(conversationsQuery);
  const { data: servers } = useSuspenseQuery(remoteServersQuery);
  const { q } = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const pullFn = useServerFn(pullConversationNow);
  const companions = servers.filter((s) => s.enabled && s.tools.some((t) => t.name === "ask"));

  const needle = q?.toLowerCase() ?? "";
  const visible = needle ? data.filter((r) => r.text.toLowerCase().includes(needle) || r.speaker.toLowerCase().includes(needle)) : data;
  const days = new Map<string, ConversationRow[]>();
  for (const r of visible) {
    const d = dayOf(r.spoken_at);
    days.set(d, [...(days.get(d) ?? []), r]);
  }
  const ordered = [...days.entries()].reverse();
  const [dayLimit, setDayLimit] = useState(7);

  const pull = useMutation({
    mutationFn: (serverId: string) => pullFn({ data: { serverId } }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(`Couldn't pull the conversation: ${r.error}`); return; }
      await qc.invalidateQueries({ queryKey: ["conversations"] });
      toast.success(r.count ? `Saved ${r.count} lines` : "Nothing new to save");
    },
    onError: () => toast.error("Couldn't pull the conversation."),
  });

  const save = useMutation({
    mutationFn: async ({ day, rows }: { day: string; rows: ConversationRow[] }) => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const name = `Conversation ${new Date(rows[0]!.spoken_at).toISOString().slice(0, 10)}.md`;
      const body = new Blob([toMarkdown(day, rows)], { type: "text/markdown" });
      const path = `${u.user.id}/${crypto.randomUUID()}-${name}`;
      const { error } = await supabase.storage.from("agent-files").upload(path, body, { contentType: "text/markdown" });
      if (error) throw error;
      const { error: e2 } = await supabase.from("files").insert({ owner_id: u.user.id, name, folder: "Conversations", storage_path: path, size_bytes: body.size, mime_type: "text/markdown", ...remoteContentFileDefaults("conversation") });
      if (e2) throw e2;
      return name;
    },
    onSuccess: async (name) => {
      await qc.invalidateQueries({ queryKey: ["files"] });
      toast.success(`Saved ${name} to Files`);
    },
    onError: () => toast.error("Couldn't save to Files."),
  });

  useWebMCP({
    name: "list_visible_conversation",
    description: "List the conversation lines currently shown (respecting the search), most recent 100.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: () =>
      runWebMCPTool("list_visible_conversation", () =>
        visible.length ? visible.slice(-100).map((r) => `${r.spoken_at} ${r.speaker}: ${r.text}`).join("\n") : "No conversation shown."),
  });

  return (
    <>
      <PageHeader
        eyebrow="Companions"
        title="Conversations"
        description="Voice talks with Ani, saved as text. Ani can push them to the hub, or you can pull a recent transcript."
        actions={companions.map((s) => (
          <Button key={s.id} size="sm" onClick={() => pull.mutate(s.id)} disabled={pull.isPending}>
            <RefreshCw className={pull.isPending ? "animate-spin" : ""} /> Pull from {s.name}
          </Button>
        ))}
      />
      <p className="mb-4 rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">{EXTERNAL_CONTENT_NOTE}</p>
      <Input
        type="search"
        className="mb-4 h-10 sm:max-w-sm"
        placeholder="Search conversations"
        aria-label="Search conversations"
        defaultValue={q ?? ""}
        onChange={(e) => navigate({ to: ".", replace: true, search: (p) => mergeSearch(p, { q: e.target.value || undefined }) })}
      />
      {data.length === 0 ? (
        <EmptyState icon={MessagesSquare} title="No conversations yet" body="Ask Ani to send your conversation to the Agent Hub inbox, or pull a recent transcript with the button above." />
      ) : ordered.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">No lines match this search.</p>
      ) : (
        <div className="space-y-3">
          {ordered.slice(0, dayLimit).map(([day, rows], i) => (
            <details key={day} open={i < 2 || !!q} className="group rounded-lg border bg-card">
              <summary className="grid min-h-12 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2 group-open:border-b">
                <h2 className="truncate text-sm font-medium">{day} <span className="font-normal text-muted-foreground">· {rows.length} line{rows.length === 1 ? "" : "s"}</span></h2>
                <Button size="sm" variant="outline" className="min-h-9" onClick={(e) => { e.preventDefault(); save.mutate({ day, rows }); }} disabled={save.isPending}>
                  <FileDown /> <span className="hidden sm:inline">Save to Files</span><span className="sm:hidden">Save</span>
                </Button>
              </summary>
              <ol className="divide-y">
                {rows.map((r) => {
                  const mine = !/^ani$/i.test(r.speaker) && r.speaker !== r.remote_servers?.name;
                  return (
                    <li key={r.id} className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-2 px-3 py-3 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:gap-3 sm:px-4">
                      <time className="pt-0.5 font-mono text-xs text-muted-foreground" dateTime={r.spoken_at}>{timeOf(r.spoken_at)}</time>
                      <div className="min-w-0">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <span className={mine ? "text-sm font-medium" : "text-sm font-medium text-primary"}>{r.speaker}</span>
                          <Badge variant="outline" className="text-[10px]">{SOURCE_LABEL[r.source] ?? r.source}</Badge>
                        </div>
                        <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{r.text}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </details>
          ))}
          <LoadMore shown={Math.min(dayLimit, ordered.length)} total={ordered.length} onMore={() => setDayLimit((l) => l + 7)} />
        </div>
      )}
      <p className="mt-6 flex items-center gap-1.5 text-xs text-muted-foreground"><Download className="size-3" /> Lines come from what Ani shares — they're her transcript or recap, not a recording.</p>
    </>
  );
}
