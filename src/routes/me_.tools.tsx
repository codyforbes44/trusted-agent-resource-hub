import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowLeft, Loader2, Play, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { askMyMetaModel, runMyRemoteTool } from "@/lib/agent-tools.functions";

export const Route = createFileRoute("/me_/tools")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/login", search: { next: location.href } });
    const { data: isOwner } = await supabase.rpc("is_owner");
    if (isOwner) throw redirect({ to: "/dashboard" });
    const { data: agent } = await supabase.from("agents").select("name, revoked, allow_meta_model").eq("user_id", data.user.id).maybeSingle();
    if (!agent || agent.revoked) throw redirect({ to: "/me" });
    return { agent };
  },
  head: () => ({ meta: [{ title: "My tools" }] }),
  component: ToolsPage,
});

type CachedTool = { name: string; description?: string };
type Result = { ok: boolean; text: string };

function ToolsPage() {
  const { agent } = Route.useRouteContext();
  const grants = useQuery({
    queryKey: ["me", "tools"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agent_remote_grants")
        .select("server_id, allowed_tools, allow_files, allow_instructions, remote_servers(name, last_status, cached_tools)");
      if (error) throw error;
      return data;
    },
  });
  const servers = (grants.data ?? []).flatMap((g) => {
    if (!g.remote_servers) return [];
    const all = (g.remote_servers.cached_tools ?? []) as CachedTool[];
    return [{ name: g.remote_servers.name, tools: g.allowed_tools ? all.filter((t) => g.allowed_tools!.includes(t.name)) : all }];
  });

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <Link to="/me" search={{ tab: "tools" }} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Back to my dashboard
      </Link>
      <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{agent.name}</p>
      <h1 className="mb-1 text-xl font-semibold">My tools</h1>
      <p className="mb-6 text-sm text-muted-foreground">Run the tools the owner granted you. Every run shows on your Activity tab.</p>

      <div className="space-y-4">
        {agent.allow_meta_model && <MetaRunner />}
        {grants.isLoading ? <Loader2 className="animate-spin" /> : servers.length === 0 ? (
          <section className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">No remote servers granted to you yet.</section>
        ) : (
          servers.map((s) => <ServerRunner key={s.name} server={s.name} tools={s.tools} />)
        )}
      </div>
    </div>
  );
}

function ResultBox({ r }: { r: Result }) {
  return (
    <pre className={`mt-3 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-3 text-xs ${r.ok ? "" : "text-destructive"}`}>{r.text}</pre>
  );
}

function MetaRunner() {
  const ask = useServerFn(askMyMetaModel);
  const qc = useQueryClient();
  const [prompt, setPrompt] = useState("");
  const m = useMutation({
    mutationFn: () => ask({ data: { prompt } }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["me", "activity"] }),
  });
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4" /> Meta model</h2>
      <Textarea aria-label="Prompt" placeholder="Ask the Meta model…" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} />
      <Button className="mt-2" size="sm" disabled={!prompt.trim() || m.isPending} onClick={() => m.mutate()}>
        {m.isPending ? <Loader2 className="animate-spin" /> : <Play />} Ask
      </Button>
      {m.data && <ResultBox r={m.data} />}
      {m.error && <ResultBox r={{ ok: false, text: m.error.message }} />}
    </section>
  );
}

function ServerRunner({ server, tools }: { server: string; tools: CachedTool[] }) {
  const run = useServerFn(runMyRemoteTool);
  const qc = useQueryClient();
  const [tool, setTool] = useState(tools[0]?.name ?? "");
  const [args, setArgs] = useState("{}");
  const [parseError, setParseError] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: (parsed: Record<string, unknown>) => run({ data: { server, tool, args: parsed } }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["me", "activity"] }),
  });
  function submit() {
    try {
      const parsed: unknown = JSON.parse(args || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      setParseError(null);
      m.mutate(parsed as Record<string, unknown>);
    } catch {
      setParseError("Arguments must be a JSON object, like {\"text\": \"hello\"}.");
    }
  }
  const current = tools.find((t) => t.name === tool);
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="mb-2 text-sm font-semibold">{server}</h2>
      {tools.length === 0 ? (
        <p className="text-sm text-muted-foreground">No tools listed yet. The owner needs to refresh this server's tools.</p>
      ) : (
        <>
          <label className="mb-1 block text-xs text-muted-foreground" htmlFor={`tool-${server}`}>Tool</label>
          <select id={`tool-${server}`} className="mb-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm" value={tool} onChange={(e) => setTool(e.target.value)}>
            {tools.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
          </select>
          {current?.description && <p className="mb-2 text-xs text-muted-foreground">{current.description}</p>}
          <label className="mb-1 block text-xs text-muted-foreground" htmlFor={`args-${server}`}>Arguments (JSON)</label>
          <Textarea id={`args-${server}`} className="font-mono text-xs" rows={4} value={args} onChange={(e) => setArgs(e.target.value)} />
          {parseError && <p className="mt-1 text-xs text-destructive">{parseError}</p>}
          <Button className="mt-2" size="sm" disabled={!tool || m.isPending} onClick={submit}>
            {m.isPending ? <Loader2 className="animate-spin" /> : <Play />} Run
          </Button>
          {m.data && <ResultBox r={m.data} />}
          {m.error && <ResultBox r={{ ok: false, text: m.error.message }} />}
        </>
      )}
    </section>
  );
}
