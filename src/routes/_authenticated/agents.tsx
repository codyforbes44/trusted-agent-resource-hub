import { Switch } from "@/components/ui/switch";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useWebMCP } from "use-webmcp-tool";
import { formatDistanceToNow } from "date-fns";
import { Bot, Check, KeyRound, Network, Pencil, Plug, ShieldOff, ShieldCheck, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { agentsQuery, remoteServersQuery, secretsQuery, type AgentRow, type RemoteServerRow } from "@/lib/hub-queries";
import { pageHead } from "@/lib/head";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";
import { PageHeader, EmptyState } from "@/components/hub/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { isProtectedSecret } from "@/lib/secret-rules";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/agents")({
  head: () => pageHead("Agents", "Identities and permissions for every AI agent connected to your hub."),
  loader: ({ context }) =>
    Promise.all([context.queryClient.ensureQueryData(agentsQuery), context.queryClient.ensureQueryData(secretsQuery), context.queryClient.ensureQueryData(remoteServersQuery)]),
  component: AgentsPage,
});

const ACCESS_LABEL = { none: "No file access", read: "Read files", write: "Read & write files" } as const;

function AgentsPage() {
  const { data: agents } = useSuspenseQuery(agentsQuery);
  const { data: secrets } = useSuspenseQuery(secretsQuery);
  const { data: remoteServers } = useSuspenseQuery(remoteServersQuery);
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState<AgentRow | null>(null);
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["agents"] }), qc.invalidateQueries({ queryKey: ["secrets"] })]);

  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: { name?: string; file_access?: "none" | "read" | "write"; revoked?: boolean; allow_meta_model?: boolean } }) => {
      const { error } = await supabase.from("agents").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const grant = useMutation({
    mutationFn: async ({ agentId, secretId, on }: { agentId: string; secretId: string; on: boolean }) => {
      if (on) {
        const { data: u } = await supabase.auth.getUser();
        const { error } = await supabase.from("secret_grants").insert({ agent_id: agentId, secret_id: secretId, owner_id: u.user!.id });
        if (error) throw error;
      } else {
        const { error } = await supabase.from("secret_grants").delete().eq("agent_id", agentId).eq("secret_id", secretId);
        if (error) throw error;
      }
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const remoteGrant = useMutation({
    mutationFn: async ({ agentId, serverId, allowed }: { agentId: string; serverId: string; allowed: string[] | null | false }) => {
      if (allowed === false) {
        const { error } = await supabase.from("agent_remote_grants").delete().eq("agent_id", agentId).eq("server_id", serverId);
        if (error) throw error;
      } else {
        const { data: u } = await supabase.auth.getUser();
        const { error } = await supabase
          .from("agent_remote_grants")
          .upsert({ agent_id: agentId, server_id: serverId, owner_id: u.user!.id, allowed_tools: allowed }, { onConflict: "agent_id,server_id" });
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["remote-servers"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const remoteFiles = useMutation({
    mutationFn: async ({ agentId, serverId, on }: { agentId: string; serverId: string; on: boolean }) => {
      const { error } = await supabase.from("agent_remote_grants").update({ allow_files: on }).eq("agent_id", agentId).eq("server_id", serverId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["remote-servers"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const remoteInstr = useMutation({
    mutationFn: async ({ agentId, serverId, on }: { agentId: string; serverId: string; on: boolean }) => {
      const { error } = await supabase.from("agent_remote_grants").update({ allow_instructions: on }).eq("agent_id", agentId).eq("server_id", serverId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["remote-servers"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("agents").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await refresh();
      toast.success("Agent removed");
    },
  });

  useWebMCP({
    name: "list_agents",
    description: "List connected agents with their status, file access and number of granted secrets.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: () =>
      runWebMCPTool("list_agents", () =>
        agents.length === 0
          ? "No agents connected."
          : agents
              .map((a) => `${a.id}: ${a.name} — ${a.revoked ? "revoked" : "active"}, ${ACCESS_LABEL[a.file_access as keyof typeof ACCESS_LABEL] ?? a.file_access}, ${a.secret_grants.length} secrets`)
              .join("\n"),
      ),
  });

  return (
    <>
      <PageHeader
        eyebrow="Identity"
        title="Agents"
        description="Each AI client you approve gets its own identity here. Set what it can touch, or cut it off instantly."
        actions={<Button asChild size="sm" variant="outline"><Link to="/connect"><Plug /> Connect an agent</Link></Button>}
      />
      {agents.length === 0 ? (
        <EmptyState icon={Bot} title="No agents connected" body="When an AI client connects to your MCP server and you approve it, it shows up here with its own permissions." action={<Button asChild size="sm"><Link to="/connect"><Plug /> See how to connect</Link></Button>} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {agents.map((a) => (
            <AgentCard
              key={a.id}
              agent={a}
              secrets={secrets.map((s) => ({ id: s.id, name: s.name }))}
              onUpdate={(patch) => update.mutate({ id: a.id, patch })}
              onGrant={(secretId, on) => grant.mutate({ agentId: a.id, secretId, on })}
              remoteServers={remoteServers}
              onRemoteGrant={(serverId, allowed) => remoteGrant.mutate({ agentId: a.id, serverId, allowed })}
              onRemoteFiles={(serverId, on) => remoteFiles.mutate({ agentId: a.id, serverId, on })}
              onRemoteInstructions={(serverId, on) => remoteInstr.mutate({ agentId: a.id, serverId, on })}
              onDelete={() => setDeleting(a)}
            />
          ))}
        </div>
      )}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its permissions are erased. If the client connects again it reappears as a new agent with default read access — use Revoke to block it permanently.
            </AlertDialogDescription>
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

function AgentCard({
  agent,
  secrets,
  onUpdate,
  onGrant,
  remoteServers,
  onRemoteGrant,
  onRemoteFiles,
  onRemoteInstructions,
  onDelete,
}: {
  agent: AgentRow;
  secrets: { id: string; name: string }[];
  onUpdate: (patch: { name?: string; file_access?: "none" | "read" | "write"; revoked?: boolean; allow_meta_model?: boolean }) => void;
  onGrant: (secretId: string, on: boolean) => void;
  remoteServers: RemoteServerRow[];
  onRemoteGrant: (serverId: string, allowed: string[] | null | false) => void;
  onRemoteFiles: (serverId: string, on: boolean) => void;
  onRemoteInstructions: (serverId: string, on: boolean) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(agent.name);
  const granted = new Set(agent.secret_grants.map((g) => g.secret_id));

  return (
    <article className={cn("rounded-lg border bg-card", agent.revoked && "opacity-70")}>
      <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b p-4">
        <div className={cn("flex size-9 items-center justify-center rounded-md border", agent.revoked ? "text-destructive" : "text-primary")}>
          <Bot className="size-4" />
        </div>
        <div className="min-w-0">
          {editing ? (
            <form
              className="flex gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim()) onUpdate({ name: name.trim() });
                setEditing(false);
              }}
            >
              <Input value={name} onChange={(e) => setName(e.target.value)} className="h-8" autoFocus aria-label="Agent name" />
              <Button size="icon" className="size-8" type="submit" aria-label="Save name"><Check /></Button>
            </form>
          ) : (
            <button className="group flex min-w-0 items-center gap-1.5 text-left" onClick={() => setEditing(true)}>
              <span className="truncate font-medium">{agent.name}</span>
              <Pencil className="size-3 shrink-0 text-muted-foreground opacity-60 group-hover:opacity-100" />
            </button>
          )}
          <p className="truncate font-mono text-[11px] text-muted-foreground">client {agent.client_id}</p>
        </div>
        <span className={cn("rounded-full border px-2 py-0.5 font-mono text-[10px]", agent.revoked ? "border-destructive/40 text-destructive" : "border-success/40 text-success")}>
          {agent.revoked ? "REVOKED" : "ACTIVE"}
        </span>
      </header>

      <div className="space-y-4 p-4">
        <dl className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <dt className="text-muted-foreground">Connected</dt>
            <dd className="font-mono">{formatDistanceToNow(new Date(agent.created_at), { addSuffix: true })}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Last seen</dt>
            <dd className="font-mono">{agent.last_seen_at ? formatDistanceToNow(new Date(agent.last_seen_at), { addSuffix: true }) : "never"}</dd>
          </div>
        </dl>

        <div>
          <p className="mb-1.5 text-xs text-muted-foreground">Files</p>
          <Select value={agent.file_access} onValueChange={(v) => onUpdate({ file_access: v as "none" | "read" | "write" })}>
            <SelectTrigger className="w-full" aria-label={`File access for ${agent.name}`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{ACCESS_LABEL.none}</SelectItem>
              <SelectItem value="read">{ACCESS_LABEL.read}</SelectItem>
              <SelectItem value="write">{ACCESS_LABEL.write}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground"><KeyRound className="size-3" /> Secrets it may read</p>
          {secrets.length === 0 ? (
            <p className="text-xs text-muted-foreground">No secrets in the vault yet.</p>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {secrets.map((s) => {
                const locked = isProtectedSecret(s.name);
                return (
                <li key={s.id}>
                  <label title={locked ? "Protected - never shared with agents" : undefined} className={cn("flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px]", locked ? "cursor-not-allowed opacity-60 text-muted-foreground" : "cursor-pointer", !locked && granted.has(s.id) ? "border-primary/50 bg-primary/10 text-primary" : "text-muted-foreground")}>
                    <Checkbox className="size-3.5" disabled={locked} checked={!locked && granted.has(s.id)} onCheckedChange={(v) => { if (!locked) onGrant(s.id, v === true); }} />
                    {s.name}
                    {locked && <span className="font-sans text-[10px]">· Protected - never shared with agents</span>}
                  </label>
                </li>
                );
              })}
            </ul>
          )}
        </div>

        <label className="flex items-center justify-between gap-3 text-xs">
          <span className="text-muted-foreground">May use Meta model</span>
          <Switch checked={agent.allow_meta_model} onCheckedChange={(v) => onUpdate({ allow_meta_model: v })} aria-label={`Let ${agent.name} use the Meta model`} />
        </label>

        <RemoteAccess agentId={agent.id} agentName={agent.name} servers={remoteServers} onChange={onRemoteGrant} onFiles={onRemoteFiles} onInstructions={onRemoteInstructions} />
      </div>

      <footer className="flex flex-wrap gap-2 border-t p-3">
        {agent.revoked ? (
          <Button size="sm" variant="outline" onClick={() => onUpdate({ revoked: false })}><ShieldCheck /> Restore access</Button>
        ) : (
          <Button size="sm" variant="outline" className="text-destructive" onClick={() => onUpdate({ revoked: true })}><ShieldOff /> Revoke</Button>
        )}
        <Button size="sm" variant="ghost" onClick={onDelete}><Trash2 /> Remove</Button>
      </footer>
    </article>
  );
}

function RemoteAccess({
  agentId,
  agentName,
  servers,
  onChange,
  onFiles,
  onInstructions,
}: {
  agentId: string;
  agentName: string;
  servers: RemoteServerRow[];
  onChange: (serverId: string, allowed: string[] | null | false) => void;
  onFiles: (serverId: string, on: boolean) => void;
  onInstructions: (serverId: string, on: boolean) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground"><Network className="size-3" /> Remote servers it may use</p>
      {servers.length === 0 ? (
        <p className="text-xs text-muted-foreground">No remote servers added yet. <Link to="/remote-servers" className="text-primary underline-offset-2 hover:underline">Add one</Link></p>
      ) : (
        <ul className="space-y-2">
          {servers.map((s) => {
            const g = s.agent_remote_grants.find((x) => x.agent_id === agentId);
            const allowed = g ? g.allowed_tools : undefined;
            return (
              <li key={s.id} className="rounded-md border p-2">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                  <label className="flex min-w-0 cursor-pointer items-center gap-2 font-mono text-[11px]">
                    <Checkbox className="size-3.5" aria-label={`Allow ${agentName} to use ${s.name}`} checked={!!g} onCheckedChange={(v) => onChange(s.id, v === true ? null : false)} />
                    <span className="truncate">{s.name}</span>
                    {!s.enabled && <span className="text-muted-foreground">(off)</span>}
                  </label>
                  {g && s.tools.length > 0 && (
                    <label className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                      <Checkbox className="size-3.5" checked={allowed === null} onCheckedChange={(v) => onChange(s.id, v === true ? null : [])} />
                      All tools
                    </label>
                  )}
                </div>
                {g && (
                  <label className="mt-2 flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Switch className="scale-75" checked={g.allow_files} onCheckedChange={(v) => onFiles(s.id, v)} aria-label={`Let ${agentName} send my files to ${s.name}`} />
                    May send my files to this server
                  </label>
                )}
                {g && (
                  <label className="mt-1 flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Switch className="scale-75" checked={g.allow_instructions} onCheckedChange={(v) => onInstructions(s.id, v)} aria-label={`Let ${agentName} read instructions from ${s.name}`} />
                    May read instructions from this server
                  </label>
                )}
                {g && allowed !== null && allowed !== undefined && (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {s.tools.map((t) => {
                      const on = allowed.includes(t.name);
                      return (
                        <li key={t.name}>
                          <label className={cn("flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px]", on ? "border-primary/50 bg-primary/10 text-primary" : "text-muted-foreground")}>
                            <Checkbox className="size-3" checked={on} onCheckedChange={(v) => onChange(s.id, v === true ? [...allowed, t.name] : allowed.filter((n) => n !== t.name))} />
                            {t.name}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
