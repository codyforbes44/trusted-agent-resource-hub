import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { ArrowDownToLine, ArrowUpFromLine, Bot, CircleAlert, CircleCheck, Copy, LogIn, RefreshCw, Zap } from "lucide-react";
import { agentsQuery, instructionsQuery, remoteServersQuery, type RemoteServerRow } from "@/lib/hub-queries";
import { saveRemoteServer, testRemoteServer } from "@/lib/remote-mcp.functions";
import { setRemoteInbox, startRemoteOAuth } from "@/lib/remote-oauth.functions";
import { pageHead } from "@/lib/head";
import { PageHeader } from "@/components/hub/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

const ZAPIER_NAME = "Zapier";
const ZAPIER_MCP_URL = "https://mcp.zapier.com/api/mcp/mcp";

export const Route = createFileRoute("/_authenticated/zapier")({
  head: () => pageHead("Zapier", "Let agents run Zapier actions and let Zaps send events into the hub."),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(remoteServersQuery), context.queryClient.ensureQueryData(agentsQuery)]),
  component: ZapierPage,
});

function ZapierPage() {
  const { data: servers } = useSuspenseQuery(remoteServersQuery);
  const { data: agents } = useSuspenseQuery(agentsQuery);
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["remote-servers"] });
  const zapier = servers.find((s) => s.name === ZAPIER_NAME) ?? null;
  const save = useServerFn(saveRemoteServer);
  const start = useServerFn(startRemoteOAuth);
  const test = useServerFn(testRemoteServer);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || (e.data as { type?: string })?.type !== "remote-oauth-done") return;
      void refresh();
      if ((e.data as { ok?: boolean }).ok && zapier) {
        toast.success("Signed in to Zapier");
        void test({ data: { id: zapier.id } }).then(refresh);
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  });

  const connect = useMutation({
    mutationFn: async () => {
      const popup = window.open("about:blank", "remote-oauth", "width=520,height=700");
      const id = zapier?.id ?? (await save({ data: { name: ZAPIER_NAME, url: ZAPIER_MCP_URL, auth_type: "oauth" } })).id;
      await refresh();
      const r = await start({ data: { id, origin: window.location.origin } });
      if (!r.ok) { popup?.close(); throw new Error(r.error); }
      if (popup) popup.location.href = r.authorizeUrl;
      else window.location.href = r.authorizeUrl;
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const testMut = useMutation({
    mutationFn: (id: string) => test({ data: { id } }),
    onSuccess: async (r) => {
      await refresh();
      if (r.ok) toast.success(`Connected · ${r.toolCount} Zapier actions found`);
      else toast.error(`Connection failed: ${r.error}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const connected = !!zapier?.oauth_connected_at;
  const tools = (zapier?.cached_tools ?? []) as { name: string; description?: string }[];
  const granted = zapier ? agents.filter((a) => zapier.agent_remote_grants.some((g) => g.agent_id === a.id)) : [];

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Integrations" title="Zapier" description="Agents run your Zapier actions through the hub, and Zaps send events into the hub." />

      <section className="rounded-lg border bg-card">
        <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b p-4">
          <div className="flex size-9 items-center justify-center rounded-md border text-primary"><ArrowUpFromLine className="size-4" /></div>
          <div className="min-w-0">
            <h2 className="truncate font-medium">Agents → Zapier actions</h2>
            <p className="truncate text-xs text-muted-foreground">
              {!zapier ? "Not set up" : !connected ? "Not signed in" : `Signed in ${formatDistanceToNow(new Date(zapier.oauth_connected_at!), { addSuffix: true })}`}
            </p>
          </div>
          <StatusPill ok={connected && zapier?.last_status === "ok"} />
        </header>
        <div className="space-y-4 p-4 text-sm">
          <div className="flex flex-wrap gap-2">
            <Button disabled={connect.isPending} onClick={() => connect.mutate()}><LogIn /> {connected ? "Reconnect Zapier" : "Connect Zapier"}</Button>
            {zapier && connected && (
              <Button variant="outline" disabled={testMut.isPending} onClick={() => testMut.mutate(zapier.id)}><RefreshCw /> Refresh actions</Button>
            )}
          </div>
          {zapier?.last_status === "error" && zapier.last_error && (
            <p className="flex items-start gap-1.5 text-xs text-destructive"><CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {zapier.last_error}</p>
          )}
          <div>
            <p className="mb-1.5 text-xs text-muted-foreground">Zapier actions available ({tools.length})</p>
            {tools.length === 0 ? (
              <p className="text-xs text-muted-foreground">None yet. Sign in, then pick actions in Zapier's MCP settings and click "Refresh actions".</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {tools.map((t) => <li key={t.name} title={t.description} className="rounded-md border px-2 py-1 font-mono text-[11px]">{t.name}</li>)}
              </ul>
            )}
          </div>
          <div>
            <p className="mb-1.5 text-xs text-muted-foreground">Agents allowed to use Zapier</p>
            {granted.length === 0 ? (
              <p className="text-xs text-muted-foreground">No agents yet. Turn Zapier on for an agent on the <Link to="/agents" className="text-primary underline">Agents page</Link>.</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {granted.map((a) => <li key={a.id} className="flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-xs text-primary"><Bot className="size-3" />{a.name}</li>)}
              </ul>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-lg border bg-card">
        <header className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 border-b p-4">
          <div className="flex size-9 items-center justify-center rounded-md border text-primary"><ArrowDownToLine className="size-4" /></div>
          <div className="min-w-0">
            <h2 className="truncate font-medium">Zaps → hub events</h2>
            <p className="truncate text-xs text-muted-foreground">Each event is saved as an instruction for agents and as a file in "Zapier inbox".</p>
          </div>
        </header>
        <div className="p-4 text-sm">
          {zapier ? <ZapInbox server={zapier} onChanged={refresh} /> : <p className="text-xs text-muted-foreground">Connect Zapier above first.</p>}
        </div>
      </section>
    </div>
  );
}

function StatusPill({ ok }: { ok: boolean }) {
  return ok
    ? <span className="flex items-center gap-1 rounded-full border border-success/40 px-2 py-0.5 font-mono text-[10px] text-success"><CircleCheck className="size-3" />CONNECTED</span>
    : <span className="flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] text-muted-foreground"><Zap className="size-3" />NOT CONNECTED</span>;
}

function ZapInbox({ server, onChanged }: { server: RemoteServerRow; onChanged: () => void }) {
  const setInbox = useServerFn(setRemoteInbox);
  const [shown, setShown] = useState<{ url: string; secret: string } | null>(null);
  const { data: events = [] } = useQuery({ ...instructionsQuery(server.id), enabled: server.inbox_enabled, refetchInterval: 15_000 });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => setInbox({ data: { id: server.id, enabled, origin: window.location.origin } }),
    onSuccess: (r) => { setShown(r.enabled ? { url: r.url, secret: r.secret } : null); onChanged(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const copy = (v: string) => navigator.clipboard.writeText(v).then(() => toast.success("Copied"));

  return (
    <div className="space-y-4">
      <label className="flex items-center justify-between gap-3">
        <span>Accept events from Zaps</span>
        <Switch checked={server.inbox_enabled} disabled={toggle.isPending} onCheckedChange={(v) => toggle.mutate(v)} aria-label="Accept events from Zaps" />
      </label>
      {server.inbox_enabled && !shown && (
        <Button size="sm" variant="outline" onClick={() => toggle.mutate(true)}>Create a new address and secret</Button>
      )}
      {shown && (
        <div className="space-y-2 rounded-md border border-warning/40 p-3 text-xs">
          <p className="text-warning">Copy the secret now — it won't be shown again.</p>
          <CopyRow label="Address" value={shown.url} onCopy={copy} />
          <CopyRow label="Secret" value={shown.secret} onCopy={copy} />
        </div>
      )}
      <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
        <li>In your Zap, add the action <b>Webhooks by Zapier → POST</b>.</li>
        <li>URL: the address above. Payload type: <b>JSON</b>, with one field <code>text</code> holding what the hub should receive.</li>
        <li>Headers: <code>Authorization</code> = <code>Bearer</code> followed by a space and the secret.</li>
      </ol>
      {server.inbox_enabled && (
        <div>
          <p className="mb-1.5 text-xs text-muted-foreground">Latest events</p>
          {events.length === 0 ? <p className="text-xs text-muted-foreground">No events yet.</p> : (
            <ul className="space-y-1.5">
              {events.slice(0, 10).map((e) => (
                <li key={e.id} className="rounded-md border p-2 text-xs">
                  <p className="font-mono text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(e.created_at), { addSuffix: true })}</p>
                  <p className="line-clamp-3 whitespace-pre-wrap">{e.text}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function CopyRow({ label, value, onCopy }: { label: string; value: string; onCopy: (v: string) => void }) {
  return (
    <div className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-2">
      <span className="text-muted-foreground">{label}</span>
      <Input readOnly value={value} className="h-8 font-mono text-[11px]" aria-label={label} />
      <Button size="icon" variant="ghost" className="size-8" onClick={() => onCopy(value)} aria-label={`Copy ${label}`}><Copy /></Button>
    </div>
  );
}
