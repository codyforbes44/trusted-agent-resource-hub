import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Bot, Copy, Download, Eye, Hexagon, KeyRound, Loader2, LogOut, ShieldOff, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Timestamp } from "@/components/hub/Timestamp";
import { formatBytes } from "@/lib/hub-queries";
import { isProtectedSecret } from "@/lib/secret-rules";
import { dashboardAccess, fileActions } from "@/lib/agent-dashboard-rules";
import { revealMySecret } from "@/lib/agent-dashboard.functions";

const TABS = ["overview", "files", "secrets", "tools", "activity", "connect"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/me")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } =>
    TABS.includes(s["tab"] as Tab) ? { tab: s["tab"] as Tab } : {},
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/login", search: { next: location.href } });
    const { data: isOwner } = await supabase.rpc("is_owner");
    if (isOwner) throw redirect({ to: "/dashboard" });
    const { data: agent } = await supabase
      .from("agents")
      .select("id, name, owner_id, client_id, file_access, revoked, allow_meta_model, created_at, last_seen_at")
      .eq("user_id", data.user.id)
      .maybeSingle();
    return { email: data.user.email ?? "", agent, access: dashboardAccess(false, agent) };
  },
  head: () => ({ meta: [{ title: "My agent dashboard" }] }),
  component: AgentDashboard,
});

const mySecretsQuery = queryOptions({
  queryKey: ["me", "secrets"],
  queryFn: async () => {
    const { data, error } = await supabase.from("secrets").select("id, name, description, updated_at").order("name");
    if (error) throw error;
    return data.filter((s) => !isProtectedSecret(s.name));
  },
});
const myFilesQuery = queryOptions({
  queryKey: ["me", "files"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("files")
      .select("id, name, folder, storage_path, size_bytes, mime_type, created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data;
  },
});
const myToolsQuery = queryOptions({
  queryKey: ["me", "tools"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("agent_remote_grants")
      .select("server_id, allowed_tools, allow_files, allow_instructions, remote_servers(name, last_status, cached_tools)");
    if (error) throw error;
    return data;
  },
});
const myActivityQuery = queryOptions({
  queryKey: ["me", "activity"],
  queryFn: async () => {
    const [calls, fails] = await Promise.all([
      supabase.from("activity_log").select("id, tool, resource, ok, detail, created_at").order("created_at", { ascending: false }).limit(200),
      supabase.rpc("my_auth_failures"),
    ]);
    if (calls.error) throw calls.error;
    const rows = [
      ...calls.data.map((c) => ({ id: c.id, at: c.created_at, ok: c.ok, label: c.tool, resource: c.resource, detail: c.detail })),
      ...(fails.data ?? []).map((f) => ({ id: f.id, at: f.created_at, ok: false, label: `sign-in rejected: ${f.reason}`, resource: f.client_id, detail: null })),
    ];
    return rows.sort((a, b) => b.at.localeCompare(a.at));
  },
  refetchInterval: 10_000,
});

function AgentDashboard() {
  const { email, agent, access } = Route.useRouteContext();
  const { tab = "overview" } = Route.useSearch();
  const navigate = useNavigate({ from: "/me" });
  const qc = useQueryClient();

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/login", replace: true });
  }

  if (access !== "agent" || !agent) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-sm text-center">
          <ShieldOff className="mx-auto mb-4 size-8 text-warning" />
          <h1 className="text-lg font-semibold">{access === "revoked" ? "Your access was revoked" : `Signed in as ${email}`}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {access === "revoked"
              ? "The hub owner has turned off this agent account. Nothing is available until they turn it back on."
              : "This account isn't linked to an agent, so there's nothing to show here."}
          </p>
          <Button className="mt-6" variant="outline" onClick={signOut}>Sign out</Button>
        </div>
      </main>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <header className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-glow">
            <Hexagon className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Agent dashboard</p>
            <h1 className="truncate text-xl font-semibold">{agent.name}</h1>
            <p className="truncate text-xs text-muted-foreground">{email}</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={signOut}><LogOut /> Sign out</Button>
      </header>

      <Tabs value={tab} onValueChange={(v) => navigate({ to: ".", search: { tab: v as Tab }, replace: true })}>
        <TabsList className="mb-4 flex h-auto flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="files">Files</TabsTrigger>
          <TabsTrigger value="secrets">Secrets</TabsTrigger>
          <TabsTrigger value="tools">Tools</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="connect">Connect</TabsTrigger>
        </TabsList>
        <TabsContent value="overview"><Overview agent={agent} /></TabsContent>
        <TabsContent value="files"><Files agent={agent} /></TabsContent>
        <TabsContent value="secrets"><Secrets /></TabsContent>
        <TabsContent value="tools"><Tools allowMeta={agent.allow_meta_model} /></TabsContent>
        <TabsContent value="activity"><ActivityTab /></TabsContent>
        <TabsContent value="connect"><Connect email={email} /></TabsContent>
      </Tabs>
    </div>
  );
}

type Agent = { id: string; name: string; owner_id: string; file_access: string; allow_meta_model: boolean; created_at: string; last_seen_at: string | null };

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Overview({ agent }: { agent: Agent }) {
  const secrets = useQuery(mySecretsQuery);
  const tools = useQuery(myToolsQuery);
  const files = useQuery(myFilesQuery);
  const fa = fileActions(agent.file_access);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title="Status">
        <dl className="space-y-1.5 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Status</dt><dd><Badge>Active</Badge></dd></div>
          <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Created</dt><dd><Timestamp iso={agent.created_at} /></dd></div>
          <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Last seen</dt><dd>{agent.last_seen_at ? <Timestamp iso={agent.last_seen_at} /> : "never"}</dd></div>
        </dl>
      </Card>
      <Card title="What you're allowed">
        <ul className="space-y-1.5 text-sm">
          <li>Files: {fa.write ? "read and write" : fa.read ? "read only" : "no access"}{fa.read && files.data ? ` · ${files.data.length} visible` : ""}</li>
          <li>Secrets: {secrets.data?.length ?? "…"} granted</li>
          <li>Remote servers: {tools.data?.length ?? "…"} granted</li>
          <li>Meta model: {agent.allow_meta_model ? "allowed" : "not allowed"}</li>
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">Only the hub owner can change these.</p>
      </Card>
    </div>
  );
}

async function logAction(agent: Agent, tool: string, resource: string, ok = true) {
  await supabase.from("activity_log").insert({ owner_id: agent.owner_id, agent_id: agent.id, agent_name: agent.name, tool: `dashboard: ${tool}`, resource, ok });
}

function Files({ agent }: { agent: Agent }) {
  const fa = fileActions(agent.file_access);
  const qc = useQueryClient();
  const files = useQuery({ ...myFilesQuery, enabled: fa.read });
  const input = useRef<HTMLInputElement>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["me"] });

  const upload = useMutation({
    mutationFn: async (list: File[]) => {
      for (const file of list) {
        const path = `${agent.owner_id}/${crypto.randomUUID()}-${file.name}`;
        const { error } = await supabase.storage.from("agent-files").upload(path, file, { contentType: file.type || "application/octet-stream" });
        if (error) throw error;
        const { error: e2 } = await supabase.from("files").insert({
          owner_id: agent.owner_id, name: file.name, folder: agent.name, storage_path: path, size_bytes: file.size, mime_type: file.type || "application/octet-stream",
        });
        if (e2) throw e2;
        await logAction(agent, "upload_file", file.name);
      }
      return list.length;
    },
    onSuccess: async (n) => { await refresh(); toast.success(`Uploaded ${n} file${n === 1 ? "" : "s"}`); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (f: { id: string; name: string; storage_path: string }) => {
      const { error: se } = await supabase.storage.from("agent-files").remove([f.storage_path]);
      if (se) throw se;
      const { error } = await supabase.from("files").delete().eq("id", f.id);
      if (error) throw error;
      await logAction(agent, "delete_file", f.name);
    },
    onSuccess: async () => { await refresh(); toast.success("File deleted"); },
    onError: (e: Error) => toast.error(e.message),
  });

  async function download(f: { name: string; storage_path: string }) {
    const { data, error } = await supabase.storage.from("agent-files").createSignedUrl(f.storage_path, 300, { download: f.name });
    if (error || !data) { toast.error("Couldn't download that file"); return; }
    await logAction(agent, "download_file", f.name);
    window.open(data.signedUrl, "_blank", "noopener");
  }

  if (!fa.read) return <Card title="Files"><p className="text-sm text-muted-foreground">The owner hasn't given you file access.</p></Card>;
  return (
    <Card title="Files">
      {fa.write && (
        <div className="mb-3">
          <input ref={input} type="file" multiple hidden onChange={(e) => { const l = Array.from(e.target.files ?? []); if (l.length) upload.mutate(l); e.target.value = ""; }} />
          <Button size="sm" onClick={() => input.current?.click()} disabled={upload.isPending}>
            {upload.isPending ? <Loader2 className="animate-spin" /> : <Upload />} Upload
          </Button>
          <span className="ml-2 text-xs text-muted-foreground">Saved into the folder "{agent.name}".</span>
        </div>
      )}
      {files.isLoading ? <Loader2 className="animate-spin" /> : !files.data?.length ? (
        <p className="text-sm text-muted-foreground">No files shared with you yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {files.data.map((f) => (
            <li key={f.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm">{f.folder ? <span className="text-muted-foreground">{f.folder}/</span> : null}{f.name}</p>
                <p className="text-xs text-muted-foreground">{formatBytes(f.size_bytes)} · <Timestamp iso={f.created_at} /></p>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button size="sm" variant="ghost" aria-label={`Download ${f.name}`} onClick={() => download(f)}><Download /></Button>
                {fa.write && <Button size="sm" variant="ghost" aria-label={`Delete ${f.name}`} onClick={() => remove.mutate(f)}><Trash2 /></Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Secrets() {
  const secrets = useQuery(mySecretsQuery);
  const reveal = useServerFn(revealMySecret);
  const [shown, setShown] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: (name: string) => reveal({ data: { name } }),
    onSuccess: (r, name) => setShown((s) => ({ ...s, [name]: r.value })),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card title="Secrets granted to you">
      {secrets.isLoading ? <Loader2 className="animate-spin" /> : !secrets.data?.length ? (
        <p className="text-sm text-muted-foreground">No secrets granted to you yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {secrets.data.map((s) => (
            <li key={s.id} className="py-2">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 truncate font-mono text-sm"><KeyRound className="size-3.5 shrink-0" />{s.name}</p>
                  {s.description && <p className="truncate text-xs text-muted-foreground">{s.description}</p>}
                </div>
                <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => m.mutate(s.name)}><Eye /> Reveal</Button>
              </div>
              {shown[s.name] !== undefined && (
                <div className="mt-2 flex items-center gap-2 rounded bg-muted px-2 py-1.5">
                  <code className="min-w-0 flex-1 break-all text-xs">{shown[s.name]}</code>
                  <Button size="sm" variant="ghost" aria-label="Copy value" onClick={() => { void navigator.clipboard.writeText(shown[s.name] ?? ""); toast.success("Copied"); }}><Copy /></Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Every reveal is recorded in the activity log.</p>
    </Card>
  );
}

type CachedTool = { name: string; description?: string };
function Tools({ allowMeta }: { allowMeta: boolean }) {
  const tools = useQuery(myToolsQuery);
  return (
    <div className="space-y-4">
      <Button asChild size="sm"><Link to="/me/tools">Open my tool page</Link></Button>
      <Card title="Meta model">
        <p className="text-sm">{allowMeta ? "You may send prompts to the Meta model with the ask_meta_model tool." : "Not allowed for you."}</p>
      </Card>
      <Card title="Remote servers">
        {tools.isLoading ? <Loader2 className="animate-spin" /> : !tools.data?.length ? (
          <p className="text-sm text-muted-foreground">No remote servers granted to you yet.</p>
        ) : (
          <ul className="space-y-4">
            {tools.data.map((g) => {
              const all = ((g.remote_servers?.cached_tools ?? []) as CachedTool[]);
              const list = g.allowed_tools ? all.filter((t) => g.allowed_tools!.includes(t.name)) : all;
              return (
                <li key={g.server_id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Bot className="size-4" />
                    <span className="font-medium">{g.remote_servers?.name ?? "Server"}</span>
                    {g.allow_files && <Badge variant="secondary">files</Badge>}
                    {g.allow_instructions && <Badge variant="secondary">instructions</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{g.allowed_tools ? `${g.allowed_tools.length} tool(s) allowed` : "All tools allowed"}</p>
                  {list.length > 0 && (
                    <ul className="mt-2 space-y-1 text-sm">
                      {list.map((t) => <li key={t.name}><span className="font-mono">{t.name}</span>{t.description ? <span className="text-muted-foreground"> — {t.description}</span> : null}</li>)}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted-foreground">Run them on your tool page, or through the hub's MCP connection with call_remote_tool.</p>
      </Card>
    </div>
  );
}

function ActivityTab() {
  const a = useQuery(myActivityQuery);
  return (
    <Card title="Your activity">
      {a.isLoading ? <Loader2 className="animate-spin" /> : !a.data?.length ? (
        <p className="text-sm text-muted-foreground">Nothing logged yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {a.data.map((r) => (
            <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="truncate"><span className={r.ok ? "" : "text-destructive"}>{r.label}</span>{r.resource ? <span className="text-muted-foreground"> · {r.resource}</span> : null}</p>
                {r.detail && <p className="truncate text-xs text-muted-foreground">{r.detail}</p>}
              </div>
              <Timestamp iso={r.at} className="shrink-0 text-xs text-muted-foreground" />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Connect({ email }: { email: string }) {
  const [origin, setOrigin] = useState("https://trusted-agent-resource-hub.lovable.app");
  useEffect(() => setOrigin(window.location.origin), []);
  const url = `${origin}/mcp`;
  return (
    <Card title="Connect your assistant">
      <ol className="list-decimal space-y-2 pl-5 text-sm">
        <li>Add this MCP address to your AI client: <code className="break-all rounded bg-muted px-1.5 py-0.5">{url}</code></li>
        <li>When the client opens a sign-in page, sign in as <span className="font-mono">{email}</span> and approve.</li>
        <li>You'll get exactly the files, secrets and tools shown on this dashboard.</li>
      </ol>
      <Button className="mt-3" size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(url); toast.success("Copied"); }}><Copy /> Copy address</Button>
    </Card>
  );
}
