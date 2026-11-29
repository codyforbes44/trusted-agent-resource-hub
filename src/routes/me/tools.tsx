import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Loader2, Network, Play, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, PageHeader } from "@/components/hub/AppShell";
import { ListSkeleton, Section } from "@/components/hub/blocks";
import { myToolsQuery, type CachedTool } from "@/lib/agent-queries";
import { askMyMetaModel, runMyRemoteTool } from "@/lib/agent-tools.functions";

export const Route = createFileRoute("/me/tools")({
  head: () => ({ meta: [{ title: "Tools · My agent dashboard" }] }),
  component: MyTools,
});

type Result = { ok: boolean; text: string };

function MyTools() {
  const { agent } = Route.useRouteContext();
  const servers = useQuery(myToolsQuery);
  if (!agent) return null;
  return (
    <>
      <PageHeader eyebrow="Agent" title="Tools" description="Run the tools the owner granted you. Every run shows on your Activity page." />
      <div className="space-y-4">
        {agent.allow_meta_model && <MetaRunner />}
        {servers.isLoading ? <ListSkeleton rows={2} /> : !servers.data?.length ? (
          <EmptyState icon={Network} title="No remote servers yet" body="The owner hasn't granted you a remote server." />
        ) : (
          servers.data.map((s) => <ServerRunner key={s.serverId} server={s.name} tools={s.tools} allTools={s.allTools} allowFiles={s.allowFiles} />)
        )}
      </div>
    </>
  );
}

function ResultBox({ r }: { r: Result }) {
  return (
    <pre role="status" className={`mt-3 max-h-[60dvh] overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-xs ${r.ok ? "" : "text-destructive"}`}>{r.text}</pre>
  );
}

function MetaRunner() {
  const ask = useServerFn(askMyMetaModel);
  const qc = useQueryClient();
  const [prompt, setPrompt] = useState("");
  const m = useMutation({ mutationFn: () => ask({ data: { prompt } }), onSettled: () => qc.invalidateQueries({ queryKey: ["me", "activity"] }) });
  return (
    <Section title={<span className="flex items-center gap-2"><Sparkles className="size-4 text-primary" /> Meta model</span>}>
      <Label htmlFor="meta-prompt" className="sr-only">Prompt</Label>
      <Textarea id="meta-prompt" placeholder="Ask the Meta model…" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} className="text-base sm:text-sm" />
      <Button className="mt-2 min-h-10 w-full sm:w-auto" disabled={!prompt.trim() || m.isPending} onClick={() => m.mutate()}>
        {m.isPending ? <Loader2 className="animate-spin" /> : <Play />} Ask
      </Button>
      {m.data && <ResultBox r={m.data} />}
      {m.error && <ResultBox r={{ ok: false, text: m.error.message }} />}
    </Section>
  );
}

function ServerRunner({ server, tools, allTools, allowFiles }: { server: string; tools: CachedTool[]; allTools: boolean; allowFiles: boolean }) {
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
      setParseError('Arguments must be a JSON object, like {"text": "hello"}.');
    }
  }
  const current = tools.find((t) => t.name === tool);
  const id = server.replace(/\W/g, "-");
  return (
    <Section
      title={server}
      actions={<>{allTools && <Badge variant="secondary">all tools</Badge>}{allowFiles && <Badge variant="secondary">files</Badge>}</>}
    >
      {tools.length === 0 ? (
        <p className="text-sm text-muted-foreground">No tools listed yet. The owner needs to refresh this server's tools.</p>
      ) : (
        <div className="space-y-3">
          <div>
            <Label htmlFor={`tool-${id}`} className="mb-1.5 block text-xs text-muted-foreground">Tool</Label>
            <Select value={tool} onValueChange={setTool}>
              <SelectTrigger id={`tool-${id}`} className="h-10"><SelectValue placeholder="Choose a tool" /></SelectTrigger>
              <SelectContent>{tools.map((t) => <SelectItem key={t.name} value={t.name}>{t.name}</SelectItem>)}</SelectContent>
            </Select>
            {current?.description && <p className="mt-1.5 text-xs text-muted-foreground">{current.description}</p>}
          </div>
          <div>
            <Label htmlFor={`args-${id}`} className="mb-1.5 block text-xs text-muted-foreground">Arguments (JSON)</Label>
            <Textarea id={`args-${id}`} className="font-mono text-base sm:text-xs" rows={4} value={args} onChange={(e) => setArgs(e.target.value)} spellCheck={false} autoCapitalize="off" autoCorrect="off" />
            {parseError && <p className="mt-1 text-xs text-destructive">{parseError}</p>}
          </div>
          <Button className="min-h-10 w-full sm:w-auto" disabled={!tool || m.isPending} onClick={submit}>
            {m.isPending ? <Loader2 className="animate-spin" /> : <Play />} Run {tool}
          </Button>
          {m.data && <ResultBox r={m.data} />}
          {m.error && <ResultBox r={{ ok: false, text: m.error.message }} />}
        </div>
      )}
    </Section>
  );
}
