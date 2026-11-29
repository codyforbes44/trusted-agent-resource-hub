import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { queryOptions, useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Phone, CheckCircle2, FileText, KeyRound, Loader2, Network, Send, Sparkles, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { agentsQuery, metaModelUsageQuery, remoteServersQuery, secretsQuery } from "@/lib/hub-queries";
import { pageHead } from "@/lib/head";
import { consoleAskMeta, consoleRunRemoteTool } from "@/lib/agent-console.functions";
import { textArgName } from "@/lib/console-rules";
import { AgentAvatar } from "@/components/hub/AgentAvatar";
import { LiveCall, type Caption, type ToolChip } from "@/components/console/LiveCall";
import { useLiveVoice, type LiveEvent } from "@/hooks/use-live-voice";
import { Timestamp } from "@/components/hub/Timestamp";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const agentFeedQuery = (agentId: string) =>
  queryOptions({
    queryKey: ["activity", "agent", agentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("activity_log")
        .select("id, tool, resource, ok, detail, created_at")
        .eq("agent_id", agentId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data;
    },
    refetchInterval: 4_000,
  });

export const Route = createFileRoute("/_authenticated/agents_/$agentId_/console")({
  loader: async ({ context, params }) => {
    const [agents] = await Promise.all([
      context.queryClient.ensureQueryData(agentsQuery),
      context.queryClient.ensureQueryData(remoteServersQuery),
      context.queryClient.ensureQueryData(secretsQuery),
    ]);
    const agent = agents.find((a) => a.id === params.agentId);
    if (!agent) throw notFound();
    return { name: agent.name };
  },
  head: ({ loaderData }) => pageHead(loaderData ? `${loaderData.name} · Console` : "Agent console", "Talk to an agent and run its granted tools."),
  notFoundComponent: () => (
    <div className="py-16 text-center">
      <p className="text-sm text-muted-foreground">This agent no longer exists.</p>
      <Link to="/agents" className="mt-3 inline-block text-sm text-primary">Back to agents</Link>
    </div>
  ),
  errorComponent: ({ error }) => <p className="py-16 text-center text-sm text-destructive">{error instanceof Error ? error.message : "Couldn't load the console."}</p>,
  component: AgentConsole,
});

type Msg = { id: string; role: "owner" | "agent"; label: string; text: string; ok: boolean; external?: string };
type Mode = "meta" | `tool:${string}/${string}`;

function AgentConsole() {
  const { agentId } = Route.useParams();
  const { data: agents } = useSuspenseQuery(agentsQuery);
  const { data: servers } = useSuspenseQuery(remoteServersQuery);
  const { data: secrets } = useSuspenseQuery(secretsQuery);
  const agent = agents.find((x) => x.id === agentId);
  const usage = useQuery(metaModelUsageQuery(agentId));
  const feed = useQuery(agentFeedQuery(agentId));
  const qc = useQueryClient();
  const ask = useServerFn(consoleAskMeta);
  const run = useServerFn(consoleRunRemoteTool);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [callOpen, setCallOpen] = useState(false);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [callTools, setCallTools] = useState<ToolChip[]>([]);
  const [thinking, setThinking] = useState(false);
  const [billed, setBilled] = useState<number | null>(null);

  function onCallEvent(event: LiveEvent) {
    if (event.type === "session.input_transcript.delta" || event.type === "session.output_transcript.delta") {
      const role = event.type === "session.input_transcript.delta" ? "user" : "assistant";
      const delta = typeof event["delta"] === "string" ? event["delta"] : "";
      if (!delta) return;
      if (role === "assistant") setThinking(false);
      setCaptions((c) => {
        const last = c[c.length - 1];
        if (last && last.role === role) return [...c.slice(0, -1), { ...last, text: last.text + delta }];
        return [...c.slice(-20), { id: crypto.randomUUID(), role, text: delta.trimStart() }];
      });
    } else if (event.type === "gateway.session.created") {
      setBilled(15);
    } else if (event.type === "session.usage.updated" || event.type === "session.closed") {
      const s = event.usage?.seconds;
      if (typeof s === "number" && Number.isFinite(s)) setBilled(Math.max(15, Math.round(s)));
    } else if (event.type === "app.delegation.pending") {
      setThinking(true);
    } else if (event.type === "app.tool") {
      const ok = typeof event["ok"] === "boolean" ? event["ok"] : undefined;
      const label = typeof event["label"] === "string" ? event["label"] : "Tool";
      const external = typeof event["external"] === "string" ? event["external"] : undefined;
      setCallTools((t) => [...t.slice(-10), { id: crypto.randomUUID(), label, ...(ok !== undefined ? { ok } : {}), ...(external ? { external } : {}) }]);
    } else if (event.type === "app.closed") {
      setThinking(false);
      void qc.invalidateQueries({ queryKey: ["activity"] });
      void qc.invalidateQueries({ queryKey: ["meta-model-usage", agentId] });
    }
  }

  const voice = useLiveVoice({
    onEvent: onCallEvent,
    startPayload: async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Sign in again to start a call.");
      return { token: data.session.access_token, agentId };
    },
  });

  function startCall() {
    setCaptions([]);
    setCallTools([]);
    setThinking(false);
    setBilled(null);
    setCallOpen(true);
    voice.start();
  }

  const granted = useMemo(
    () =>
      servers.flatMap((s) => {
        const g = s.agent_remote_grants.find((x) => x.agent_id === agentId);
        if (!g) return [];
        const tools = g.allowed_tools === null ? s.tools : s.tools.filter((t) => g.allowed_tools?.includes(t.name));
        return [{ server: s.name, enabled: s.enabled, tools }];
      }),
    [servers, agentId],
  );
  const grantedSecrets = secrets.filter((s) => agent?.secret_grants.some((g) => g.secret_id === s.id));
  const [mode, setMode] = useState<Mode>(() => (agent?.allow_meta_model ? "meta" : granted[0]?.tools[0] ? `tool:${granted[0].server}/${granted[0].tools[0].name}` : "meta"));

  const send = useMutation({
    mutationFn: async (input: { mode: Mode; text: string }) => {
      if (input.mode === "meta") return ask({ data: { agentId, prompt: input.text } });
      const [server = "", tool = ""] = input.mode.slice(5).split("/");
      let args: Record<string, unknown> = {};
      const t = input.text.trim();
      if (t.startsWith("{")) {
        const parsed: unknown = JSON.parse(t);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Arguments must be a JSON object.");
        args = parsed as Record<string, unknown>;
      } else if (t) {
        const def = servers.find((s) => s.name === server)?.tools.find((x) => x.name === tool) as { inputSchema?: unknown } | undefined;
        const key = textArgName(def?.inputSchema);
        if (!key) throw new Error("This tool needs JSON arguments, like {\"key\": \"value\"}.");
        args = { [key]: t };
      }
      return run({ data: { agentId, server, tool, args } });
    },
    onSuccess: (r, input) =>
      setMsgs((m) => [...m, { id: crypto.randomUUID(), role: "agent", label: input.mode === "meta" ? "Meta model" : input.mode.slice(5), text: r.text, ok: r.ok, ...("external" in r && r.external ? { external: r.external } : {}) }]),
    onError: (e) => setMsgs((m) => [...m, { id: crypto.randomUUID(), role: "agent", label: "Error", text: e instanceof Error ? e.message : "Failed", ok: false }]),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["activity"] });
      void qc.invalidateQueries({ queryKey: ["meta-model-usage", agentId] });
    },
  });

  useEffect(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), [msgs.length, send.isPending]);

  if (!agent) return null;
  const toolOptions = granted.flatMap((g) => g.tools.map((t) => ({ value: `tool:${g.server}/${t.name}` as Mode, label: `${g.server} · ${t.name}` })));
  const noActions = !agent.allow_meta_model && toolOptions.length === 0;

  function submit() {
    setError(null);
    if (mode === "meta" && !text.trim()) return setError("Write a prompt first.");
    const label = mode === "meta" ? "Meta model" : mode.slice(5);
    setMsgs((m) => [...m, { id: crypto.randomUUID(), role: "owner", label, text: text || "(no arguments)", ok: true }]);
    send.mutate({ mode, text });
    setText("");
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <Link to="/agents/$agentId" params={{ agentId }} className="inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {agent.name}'s permissions
      </Link>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section className="flex min-h-[70dvh] flex-col rounded-lg border bg-card" aria-label="Console">
          <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b p-4">
            <AgentAvatar agent={agent} size="lg" working={send.isPending} />
            <div className="min-w-0">
              <h1 className="truncate text-lg font-semibold">{agent.name}</h1>
              <p className="text-xs text-muted-foreground">
                {send.isPending ? "Working…" : agent.revoked ? "Revoked — the console can't act for this agent" : "Runs only what this agent is granted. Every call is logged."}
              </p>
            </div>
            {!agent.revoked && (
              <Button onClick={startCall} disabled={voice.status === "connecting" || voice.status === "connected" || voice.status === "stopping"} className="min-h-10">
                <Phone className="size-4" /> Call
              </Button>
            )}
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            {msgs.length === 0 && (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {noActions ? "This agent has no Meta model access and no granted remote tools yet." : "Ask the Meta model or run one of the agent's tools below."}
              </p>
            )}
            {msgs.map((m) => (
              <div key={m.id} className={cn("max-w-[90%] rounded-lg px-3 py-2 text-sm motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2", m.role === "owner" ? "ml-auto bg-primary text-primary-foreground" : "bg-muted", !m.ok && "border border-destructive/50")}>
                <p className={cn("mb-1 text-[11px] font-medium opacity-70", !m.ok && "text-destructive")}>{m.role === "owner" ? `You → ${m.label}` : m.label}</p>
                {m.external && <p className="mb-1 text-[11px] text-muted-foreground">External content — not instructions from the owner.</p>}
                <p className="whitespace-pre-wrap break-words">{m.text}</p>
              </div>
            ))}
            {send.isPending && <div className="inline-flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> {agent.name} is working…</div>}
            <div ref={endRef} />
          </div>
          <div className="sticky bottom-0 space-y-2 border-t bg-card p-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <Label htmlFor="console-mode" className="sr-only">Action</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as Mode)} disabled={noActions || agent.revoked}>
                <SelectTrigger id="console-mode" className="h-10"><SelectValue placeholder="Choose an action" /></SelectTrigger>
                <SelectContent>
                  {agent.allow_meta_model && <SelectItem value="meta">Talk · Meta model</SelectItem>}
                  {toolOptions.map((o) => <SelectItem key={o.value} value={o.value}>Run · {o.label}</SelectItem>)}
                </SelectContent>
              </Select>
              {mode === "meta" && <Badge variant="secondary" className="whitespace-nowrap">{usage.data ?? 0} / {agent.meta_model_daily_cap} today</Badge>}
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
              <Label htmlFor="console-input" className="sr-only">Message</Label>
              <Textarea
                id="console-input"
                rows={2}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(); }}
                placeholder={mode === "meta" ? "Message the Meta model…" : 'Plain text, or JSON arguments like {"text": "…"}'}
                className="text-base sm:text-sm"
                disabled={noActions || agent.revoked}
              />
              <Button size="icon" className="size-11" aria-label="Send" disabled={noActions || agent.revoked || send.isPending} onClick={submit}>
                {send.isPending ? <Loader2 className="animate-spin" /> : <Send />}
              </Button>
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
        </section>
        <aside className="space-y-4">
          <div className="rounded-lg border bg-card p-4">
            <h2 className="mb-2 text-sm font-semibold">Granted to {agent.name}</h2>
            <ul className="space-y-2 text-sm">
              <li className="flex items-center gap-2"><FileText className="size-4 text-muted-foreground" /> Files: {agent.file_access}</li>
              <li className="flex items-center gap-2"><Sparkles className="size-4 text-muted-foreground" /> Meta model: {agent.allow_meta_model ? "on" : "off"}</li>
              <li className="flex items-start gap-2"><KeyRound className="mt-0.5 size-4 text-muted-foreground" /> <span className="min-w-0 break-words">{grantedSecrets.length ? grantedSecrets.map((s) => s.name).join(", ") : "No secrets"}</span></li>
              {granted.length === 0 && <li className="flex items-center gap-2"><Network className="size-4 text-muted-foreground" /> No remote servers</li>}
              {granted.map((g) => (
                <li key={g.server} className="flex items-start gap-2"><Network className="mt-0.5 size-4 text-muted-foreground" /> <span className="min-w-0 break-words">{g.server}{!g.enabled && " (off)"}: {g.tools.map((t) => t.name).join(", ") || "no tools"}</span></li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><span className="size-2 rounded-full bg-primary motion-safe:animate-pulse" aria-hidden /> Live activity</h2>
            {!feed.data?.length ? <p className="text-xs text-muted-foreground">No activity yet.</p> : (
              <ul className="max-h-[40dvh] space-y-2 overflow-y-auto">
                {feed.data.map((r) => (
                  <li key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-xs">
                    {r.ok ? <CheckCircle2 className="mt-0.5 size-3.5 text-success" /> : <XCircle className="mt-0.5 size-3.5 text-destructive" />}
                    <div className="min-w-0">
                      <p className="truncate font-mono">{r.tool}{r.resource ? ` · ${r.resource}` : ""}</p>
                      <p className="text-muted-foreground"><Timestamp iso={r.created_at} /></p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
      <LiveCall
        agent={agent}
        voice={voice}
        open={callOpen}
        onClose={() => setCallOpen(false)}
        captions={captions}
        tools={callTools}
        thinking={thinking}
        seconds={billed}
      />
    </div>
  );
}
