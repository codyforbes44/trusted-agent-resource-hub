import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { useWebMCP } from "use-webmcp-tool";
import { formatWhen } from "@/lib/when";
import { ArrowLeft, ChevronRight, BookUser, CircleAlert, CircleCheck, Copy, Inbox, KeyRound, LogIn, Network, Pencil, Plus, RefreshCw, Trash2, Unplug } from "lucide-react";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { instructionsQuery, remoteServersQuery, savedAnswersQuery, type RemoteServerRow } from "@/lib/hub-queries";
import { useQuery } from "@tanstack/react-query";
import { disconnectRemoteOAuth, setRemoteInbox, startRemoteOAuth } from "@/lib/remote-oauth.functions";
import { saveRemoteServer, testRemoteServer } from "@/lib/remote-mcp.functions";
import { askKnowledgeSummary } from "@/lib/conversations.functions";
import { pageHead } from "@/lib/head";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";
import { PageHeader, EmptyState } from "@/components/hub/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { EXTERNAL_CONTENT_NOTE } from "@/lib/remote-content";

export const Route = createFileRoute("/_authenticated/remote-servers")({
  validateSearch: (s: Record<string, unknown>): { server?: string } => (typeof s["server"] === "string" ? { server: s["server"] } : {}),
  head: () => pageHead("Remote servers", "Outside MCP servers the hub relays to your agents."),
  loader: ({ context }) => context.queryClient.ensureQueryData(remoteServersQuery),
  component: RemoteServersPage,
});

type AuthType = "none" | "bearer" | "header" | "query" | "oauth";
type Kind = "mcp" | "rest";
const AUTH_LABEL: Record<AuthType, string> = { none: "No sign-in", bearer: "Bearer token / API key", header: "Custom header", query: "Key in address (query parameter)", oauth: "Sign in with account (OAuth)" };

function RemoteServersPage() {
  const { data: servers } = useSuspenseQuery(remoteServersQuery);
  const { server: selectedId } = Route.useSearch();
  const selected = selectedId ? servers.filter((s) => s.id === selectedId) : [];
  const qc = useQueryClient();
  const [editing, setEditing] = useState<RemoteServerRow | "new" | null>(null);
  const [deleting, setDeleting] = useState<RemoteServerRow | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["remote-servers"] });
  const test = useServerFn(testRemoteServer);

  const testMut = useMutation({
    mutationFn: (id: string) => test({ data: { id } }),
    onSuccess: async (r) => {
      await refresh();
      if (r.ok) toast.success(`Connected · ${r.toolCount} tools found`);
      else toast.error(`Connection failed: ${r.error}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = useMutation({
    mutationFn: async ({ id, enabled }: { id: string; enabled: boolean }) => {
      const { error } = await supabase.from("remote_servers").update({ enabled }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("remote_servers").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ["agents"] })]);
      toast.success("Server removed");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  useWebMCP({
    name: "list_remote_servers",
    description: "List remote MCP servers added to the hub, their status and tool counts.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: () =>
      runWebMCPTool("list_remote_servers", () =>
        servers.length === 0
          ? "No remote servers."
          : servers.map((s) => `${s.name} (${s.url}) — ${s.enabled ? "on" : "off"}, ${s.last_status ?? "untested"}, ${s.tools.length} tools, ${s.agent_remote_grants.length} agents`).join("\n"),
      ),
  });

  return (
    <>
      <PageHeader
        eyebrow="Relay"
        title="Remote servers"
        description="Add outside MCP servers. The hub connects to them and passes their tools to the agents you choose — every call is logged."
        actions={<Button size="sm" onClick={() => setEditing("new")}><Plus /> Add server</Button>}
      />
      {servers.length === 0 ? (
        <EmptyState icon={Network} title="No remote servers yet" body="Add a server's address and sign-in key, test it, then choose which agents may use it on the Agents page." action={<Button size="sm" onClick={() => setEditing("new")}><Plus /> Add server</Button>} />
      ) : !selectedId ? (
        <ul className="divide-y rounded-lg border bg-card">
          {servers.map((s) => (
            <li key={s.id}>
              <Link to="/remote-servers" search={{ server: s.id }} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary/40", !s.enabled && "opacity-70")}>
                <div className="min-w-0">
                  <p className="truncate font-medium">{s.name}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                    <StatusBadge status={s.last_status} />
                    <span className="text-muted-foreground">{s.enabled ? "On" : "Off"}</span>
                    <span className="text-muted-foreground">{s.kind === "rest" ? "API" : `${s.tools.length} tools`}</span>
                    <span className="text-muted-foreground">{s.agent_remote_grants.length} agent{s.agent_remote_grants.length === 1 ? "" : "s"}</span>
                  </p>
                </div>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      ) : selected.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-sm text-muted-foreground">This server no longer exists.</p>
          <Link to="/remote-servers" className="mt-3 inline-block text-sm text-primary">Back to remote servers</Link>
        </div>
      ) : (
        <div className="mx-auto max-w-2xl">
          <Link to="/remote-servers" className="mb-4 inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> All remote servers
          </Link>
          {selected.map((s) => (
            <article key={s.id} className={cn("rounded-lg border bg-card", !s.enabled && "opacity-70")}>
              <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b p-4">
                <div className="min-w-0">
                  <h2 className="truncate font-semibold">{s.name}</h2>
                  <p className="truncate font-mono text-xs text-muted-foreground">{s.url}</p>
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  {s.enabled ? "On" : "Off"}
                  <Switch aria-label={`Turn ${s.name} on or off`} checked={s.enabled} onCheckedChange={(v) => toggle.mutate({ id: s.id, enabled: v })} />
                </label>
              </header>
              <div className="space-y-3 p-4 text-xs">
                <p className="rounded-md border bg-muted/40 px-3 py-2 text-muted-foreground">{EXTERNAL_CONTENT_NOTE}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <StatusBadge status={s.last_status} />
                  <span className="text-muted-foreground">{AUTH_LABEL[s.auth_type as AuthType] ?? s.auth_type}</span>
                  <span className="text-muted-foreground">{s.agent_remote_grants.length} agent{s.agent_remote_grants.length === 1 ? "" : "s"} allowed</span>
                  {s.agent_remote_grants.some((g) => g.allow_files) && (
                    <span className="text-muted-foreground">· files allowed for {s.agent_remote_grants.filter((g) => g.allow_files).length}</span>
                  )}
                  {s.last_checked_at && <span className="text-muted-foreground">checked {formatWhen(s.last_checked_at)}</span>}
                </div>
                {s.auth_type === "oauth" && <OAuthRow server={s} onChanged={refresh} />}
                {s.last_status === "error" && s.last_error && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-destructive">{s.last_error}</p>}
                {s.kind === "rest" ? (
                  <p className="text-muted-foreground">API service. Granted agents send requests with <span className="font-mono">call_external_api</span>; the hub adds the key and stays on this address.</p>
                ) : <div>
                  <p className="mb-1.5 text-muted-foreground">Tools ({s.tools.length})</p>
                  {s.tools.length === 0 ? (
                    <p className="text-muted-foreground">Test the connection to load tools.</p>
                  ) : (
                    <ul className="max-h-48 space-y-1 overflow-y-auto">
                      {s.tools.map((t) => (
                        <li key={t.name} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-md border px-2 py-1">
                          <span className="min-w-0"><span className="font-mono">{t.name}</span>{t.description && <span className="block truncate text-muted-foreground">{t.description}</span>}</span>
                          <span className={cn("shrink-0 self-center rounded px-1.5 py-0.5 text-[10px]", t.readOnly ? "bg-primary/10 text-primary" : "bg-amber-500/10 text-amber-500")}>{t.readOnly ? "read-only" : "can change"}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>}
              </div>
              <InboxPanel server={s} onChanged={refresh} />
              {(s.inbox_enabled || s.tools.some((t) => t.name === "ask")) && <CapabilitiesPanel server={s} />}
              <footer className="flex flex-wrap gap-2 border-t p-3">
                <Button size="sm" variant="outline" className="min-h-10" disabled={testMut.isPending && testMut.variables === s.id} onClick={() => testMut.mutate(s.id)}>
                  <RefreshCw className={cn(testMut.isPending && testMut.variables === s.id && "animate-spin")} /> Test & refresh tools
                </Button>
                {s.tools.some((t) => t.name === "ask") && <KnowledgeButton id={s.id} name={s.name} />}
                <Button size="sm" variant="ghost" className="min-h-10" onClick={() => setEditing(s)}><Pencil /> Edit</Button>
                <Button size="sm" variant="ghost" className="min-h-10" onClick={() => setDeleting(s)}><Trash2 /> Remove</Button>
              </footer>
            </article>
          ))}
        </div>
      )}

      {editing && (
        <ServerDialog
          server={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(id, auth) => { setEditing(null); void refresh(); if (auth !== "oauth") testMut.mutate(id); }}
        />
      )}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Agents immediately lose access to its tools, and its saved key is deleted.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && remove.mutate(deleting.id)}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function StatusBadge({ status }: { status: string | null }) {
  if (status === "ok") return <span className="flex items-center gap-1 text-primary"><CircleCheck className="size-3.5" /> Connected</span>;
  if (status === "error") return <span className="flex items-center gap-1 text-destructive"><CircleAlert className="size-3.5" /> Failing</span>;
  return <span className="text-muted-foreground">Not tested</span>;
}

function ServerDialog({ server, onClose, onSaved }: { server: RemoteServerRow | null; onClose: () => void; onSaved: (id: string, auth: AuthType) => void }) {
  const save = useServerFn(saveRemoteServer);
  const [name, setName] = useState(server?.name ?? "");
  const [url, setUrl] = useState(server?.url ?? "https://");
  const [kind, setKind] = useState<Kind>((server?.kind as Kind) ?? "mcp");
  const [authType, setAuthType] = useState<AuthType>((server?.auth_type as AuthType) ?? "bearer");
  const authChoices = (Object.keys(AUTH_LABEL) as AuthType[]).filter((k) => (kind === "rest" ? k !== "oauth" : k !== "query"));
  const [headerName, setHeaderName] = useState(server?.header_name ?? "");
  const [token, setToken] = useState("");
  const mut = useMutation({
    mutationFn: () =>
      save({ data: { id: server?.id, name, url, kind, auth_type: authType, header_name: authType === "header" || authType === "query" ? headerName : undefined, token: token || undefined } }),
    onSuccess: (r) => { toast.success("Server saved"); onSaved(r.id, authType); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{server ? `Edit ${server.name}` : "Add remote server"}</DialogTitle>
          <DialogDescription>Keys are encrypted and never shown again or passed to agents.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); mut.mutate(); }}>
          <div className="space-y-1.5"><Label htmlFor="rs-name">Name</Label><Input id="rs-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="github" required /></div>
          <div className="space-y-1.5">
            <Label htmlFor="rs-kind">Type</Label>
            <Select value={kind} onValueChange={(v) => { setKind(v as Kind); if (v === "rest" && authType === "oauth") setAuthType("bearer"); if (v === "mcp" && authType === "query") setAuthType("bearer"); }}>
              <SelectTrigger id="rs-kind" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="mcp">MCP server</SelectItem>
                <SelectItem value="rest">API (REST) with an API key</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="rs-url">{kind === "rest" ? "API base address" : "Server address"}</Label><Input id="rs-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/mcp" required /></div>
          <div className="space-y-1.5">
            <Label htmlFor="rs-auth">Sign-in</Label>
            <Select value={authType} onValueChange={(v) => setAuthType(v as AuthType)}>
              <SelectTrigger id="rs-auth" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {authChoices.map((k) => <SelectItem key={k} value={k}>{AUTH_LABEL[k]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {(authType === "header" || authType === "query") && (
            <div className="space-y-1.5"><Label htmlFor="rs-header">{authType === "query" ? "Parameter name" : "Header name"}</Label><Input id="rs-header" value={headerName} onChange={(e) => setHeaderName(e.target.value)} placeholder={authType === "query" ? "api_key" : "X-API-Key"} required /></div>
          )}
          {authType !== "none" && authType !== "oauth" && (
            <div className="space-y-1.5">
              <Label htmlFor="rs-token">{authType === "header" ? "Header value" : "Token or API key"}</Label>
              <Input id="rs-token" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder={server ? "Leave blank to keep the saved key" : ""} required={!server || server.auth_type === "none" || server.auth_type === "oauth"} />
            </div>
          )}
          {authType === "oauth" && (
            <p className="rounded-md border bg-muted/40 p-2 text-xs text-muted-foreground">After saving, click <strong>Connect</strong> on the server card to sign in on the remote service (for example with Google).</p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={mut.isPending}>{mut.isPending ? "Saving…" : authType === "oauth" ? "Save" : "Save & test"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function OAuthRow({ server, onChanged }: { server: RemoteServerRow; onChanged: () => void }) {
  const start = useServerFn(startRemoteOAuth);
  const disconnect = useServerFn(disconnectRemoteOAuth);
  const test = useServerFn(testRemoteServer);
  const connected = !!server.oauth_connected_at;
  const needsSignIn = connected && server.last_status === "error" && /sign-in|HTTP 401/i.test(server.last_error ?? "");

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || (e.data as { type?: string })?.type !== "remote-oauth-done") return;
      onChanged();
      if ((e.data as { ok?: boolean }).ok) {
        toast.success("Signed in");
        void test({ data: { id: server.id } }).then(onChanged);
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [server.id, onChanged, test]);

  const connect = useMutation({
    mutationFn: async () => {
      const popup = window.open("about:blank", "remote-oauth", "width=520,height=700");
      const r = await start({ data: { id: server.id, origin: window.location.origin } });
      if (!r.ok) { popup?.close(); throw new Error(r.error); }
      if (popup) popup.location.href = r.authorizeUrl;
      else window.location.href = r.authorizeUrl;
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const disc = useMutation({
    mutationFn: () => disconnect({ data: { id: server.id } }),
    onSuccess: () => { toast.success("Disconnected"); onChanged(); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border p-2">
      <p className="flex min-w-0 items-center gap-1.5">
        <KeyRound className="size-3.5 shrink-0" />
        <span className="truncate">
          {!connected ? "Not signed in" : needsSignIn ? "Sign-in needed" : `Connected${server.oauth_account ? ` as ${server.oauth_account}` : ""} · ${formatWhen(server.oauth_connected_at!)}`}
        </span>
      </p>
      <div className="flex shrink-0 gap-1.5">
        <Button size="sm" variant={connected && !needsSignIn ? "ghost" : "default"} disabled={connect.isPending} onClick={() => connect.mutate()}>
          <LogIn /> {connected ? "Reconnect" : "Connect"}
        </Button>
        {connected && <Button size="sm" variant="ghost" onClick={() => disc.mutate()}><Unplug /> Disconnect</Button>}
      </div>
    </div>
  );
}

function InboxPanel({ server, onChanged }: { server: RemoteServerRow; onChanged: () => void }) {
  const setInbox = useServerFn(setRemoteInbox);
  const qc = useQueryClient();
  const [issued, setIssued] = useState<{ url: string; secret: string } | null>(null);
  const { data: items } = useQuery({ ...instructionsQuery(server.id), enabled: server.inbox_enabled });
  const mut = useMutation({
    mutationFn: (enabled: boolean) => setInbox({ data: { id: server.id, enabled, origin: window.location.origin } }),
    onSuccess: (r) => { setIssued(r.enabled ? { url: r.url, secret: r.secret } : null); onChanged(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("remote_instructions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["remote-instructions", server.id] }),
    onError: (e: Error) => toast.error(e.message),
  });
  const readers = server.agent_remote_grants.filter((g) => g.allow_instructions).length;
  const copy = (v: string) => { void navigator.clipboard.writeText(v); toast.success("Copied"); };

  return (
    <section className="space-y-2 border-t p-4 text-xs">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <p className="flex min-w-0 items-center gap-1.5 font-medium"><Inbox className="size-3.5 shrink-0" /> Inbox <span className="truncate font-normal text-muted-foreground">· {readers} agent{readers === 1 ? "" : "s"} may read</span></p>
        <Switch aria-label={`Inbox for ${server.name}`} checked={server.inbox_enabled} disabled={mut.isPending} onCheckedChange={(v) => mut.mutate(v)} />
      </div>
      {issued && (
        <div className="space-y-1.5 rounded-md border border-primary/40 bg-primary/5 p-2">
          <p>Paste these into the remote service's webhook settings. The secret is shown only once.</p>
          {([["Address", issued.url], ["Secret", issued.secret]] as const).map(([label, v]) => (
            <div key={label} className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-2">
              <span className="text-muted-foreground">{label}</span>
              <code className="truncate font-mono">{v}</code>
              <Button size="icon" variant="ghost" className="size-6" aria-label={`Copy ${label}`} onClick={() => copy(v)}><Copy className="size-3" /></Button>
            </div>
          ))}
          <p className="text-muted-foreground">It sends POST with header <code>Authorization: Bearer &lt;secret&gt;</code> and body <code>{'{"text": "..."}'}</code>.</p>
        </div>
      )}
      {server.inbox_enabled && !issued && (
        <div className="flex items-center gap-2 text-muted-foreground">
          Lost the secret? <Button size="sm" variant="ghost" className="h-6 px-2" onClick={() => mut.mutate(true)}>Issue new secret</Button>
        </div>
      )}
      {server.inbox_enabled && (
        items && items.length > 0 ? (
          <ul className="max-h-56 space-y-1 overflow-y-auto">
            {items.map((m) => (
              <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-md border px-2 py-1">
                <span className="min-w-0">
                  <span className="block whitespace-pre-wrap break-words">{m.text}</span>
                  <span className="text-muted-foreground">{formatWhen(m.created_at)} · {m.read_at ? "read by agent" : "unread"}</span>
                </span>
                <Button size="icon" variant="ghost" className="size-6 shrink-0" aria-label="Delete message" onClick={() => del.mutate(m.id)}><Trash2 className="size-3" /></Button>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted-foreground">No messages yet.</p>
      )}
    </section>
  );
}

function KnowledgeButton({ id, name }: { id: string; name: string }) {
  const ask = useServerFn(askKnowledgeSummary);
  const qc = useQueryClient();
  const mut = useMutation({
    mutationFn: () => ask({ data: { serverId: id } }),
    onSuccess: async (r) => {
      if (!r.ok) { toast.error(`Couldn't get the summary: ${r.error}`); return; }
      await qc.invalidateQueries({ queryKey: ["files"] });
      toast.success(`Saved ${r.name} to Files`);
    },
    onError: () => toast.error("Couldn't get the summary."),
  });
  return (
    <Button size="sm" variant="outline" disabled={mut.isPending} onClick={() => mut.mutate()}>
      <BookUser className={cn(mut.isPending && "animate-pulse")} /> {mut.isPending ? `Asking ${name}…` : `Save what ${name} knows`}
    </Button>
  );
}

const SAVED_WAYS = [
  { source: "inbox", title: "Messages sent to the inbox", where: "Saved word for word in Conversations, the inbox list, and as its own file in the inbox folder in Files." },
  { source: "pull", title: "Answers to “Pull”", where: "Saved word for word in Conversations, split into lines by speaker." },
  { source: "relay", title: "Answers to an agent's “ask”", where: "Saved word for word in Conversations, next to what the agent said." },
] as const;

function CapabilitiesPanel({ server }: { server: RemoteServerRow }) {
  const { data } = useQuery(savedAnswersQuery(server.id, server.name));
  return (
    <div className="space-y-3 border-t p-4 text-sm">
      <p className="text-muted-foreground">Capabilities · which {server.name} answers are saved</p>
      <ul className="space-y-3">
        {SAVED_WAYS.map((w) => {
          const last = data?.[w.source];
          return (
            <li key={w.source} className="rounded-md border p-3">
              <p className="font-medium">{w.title}</p>
              <p className="text-xs text-muted-foreground">{w.where}</p>
              {last ? (
                <blockquote className="mt-2 border-l-2 border-primary pl-3 text-xs">
                  <p className="line-clamp-4 whitespace-pre-wrap break-words">“{last.text}”</p>
                  <footer className="mt-1 text-muted-foreground">{server.name}, {formatWhen(last.spoken_at)}</footer>
                </blockquote>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">Nothing saved this way yet.</p>
              )}
            </li>
          );
        })}
        <li className="rounded-md border p-3">
          <p className="font-medium">“Save what {server.name} knows” summaries</p>
          <p className="text-xs text-muted-foreground">Saved word for word as a dated file in the {server.name} folder in Files.</p>
        </li>
      </ul>
      <p className="text-xs text-muted-foreground">Not saved: audio, and anything {server.name} says only during a call without sending it to the hub.</p>
    </div>
  );
}
