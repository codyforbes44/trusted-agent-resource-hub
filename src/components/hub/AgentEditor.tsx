import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Bot, Check, KeyRound, Network, Pencil, ShieldOff, ShieldCheck, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { metaModelUsageQuery, type AgentRow, type RemoteServerRow } from "@/lib/hub-queries";
import { parseMetaDailyCap } from "@/lib/meta-model-rules";
import { Timestamp } from "@/components/hub/Timestamp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { isProtectedSecret } from "@/lib/secret-rules";
import { cn } from "@/lib/utils";
import { ConfirmButton } from "@/components/hub/blocks";

export const ACCESS_LABEL = { none: "No file access", read: "Read files", write: "Read & write files" } as const;

/** Owner-side writes for agent permissions; RLS limits them to the owner. */
export function useAgentActions() {
  const qc = useQueryClient();
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["agents"] }), qc.invalidateQueries({ queryKey: ["secrets"] })]);
  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: { name?: string; file_access?: "none" | "read" | "write"; revoked?: boolean; allow_meta_model?: boolean; meta_model_daily_cap?: number } }) => {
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

  return { update, grant, remoteGrant, remoteFiles, remoteInstr, remove };
}

export function AgentCard({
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
  onUpdate: (patch: { name?: string; file_access?: "none" | "read" | "write"; revoked?: boolean; allow_meta_model?: boolean; meta_model_daily_cap?: number }) => void;
  onGrant: (secretId: string, on: boolean) => void;
  remoteServers: RemoteServerRow[];
  onRemoteGrant: (serverId: string, allowed: string[] | null | false) => void;
  onRemoteFiles: (serverId: string, on: boolean) => void;
  onRemoteInstructions: (serverId: string, on: boolean) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(agent.name);
  const [capDraft, setCapDraft] = useState(String(agent.meta_model_daily_cap));
  const usage = useQuery(metaModelUsageQuery(agent.id));
  useEffect(() => {
    setCapDraft(String(agent.meta_model_daily_cap));
  }, [agent.meta_model_daily_cap]);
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
            <dt className="text-muted-foreground">Approved</dt>
            <dd className="font-mono"><Timestamp iso={agent.created_at} /></dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{agent.last_seen_at ? "Connected · last seen" : "Last seen"}</dt>
            <dd className="font-mono">{agent.last_seen_at ? <Timestamp iso={agent.last_seen_at} /> : "never"}</dd>
          </div>
        </dl>

        <div>
          <p className="mb-1.5 text-xs text-muted-foreground">Files</p>
          <Select value={agent.file_access} onValueChange={(v) => onUpdate({ file_access: v as "none" | "read" | "write" })}>
            <SelectTrigger className="h-10 w-full" aria-label={`File access for ${agent.name}`}><SelectValue /></SelectTrigger>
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
                  <label title={locked ? "Protected - never shared with agents" : undefined} className={cn("flex items-center gap-1.5 rounded-md border px-2.5 py-2 font-mono text-[11px]", locked ? "cursor-not-allowed opacity-60 text-muted-foreground" : "cursor-pointer", !locked && granted.has(s.id) ? "border-primary/50 bg-primary/10 text-primary" : "text-muted-foreground")}>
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

        <div className="space-y-3 rounded-md border p-3">
          <label className="flex min-h-10 items-center justify-between gap-3 text-xs">
            <span className="text-muted-foreground">May use Meta model</span>
            <Switch checked={agent.allow_meta_model} onCheckedChange={(v) => onUpdate({ allow_meta_model: v })} aria-label={`Let ${agent.name} use the Meta model`} />
          </label>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cap = parseMetaDailyCap(capDraft);
              if (cap === null) {
                toast.error("Daily cap must be a whole number of 0 or more.");
                return;
              }
              if (cap !== agent.meta_model_daily_cap) onUpdate({ meta_model_daily_cap: cap });
            }}
          >
            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
              <label htmlFor={`meta-cap-${agent.id}`} className="text-muted-foreground">Daily Meta cap (UTC)</label>
              <span className="font-mono text-[11px] text-muted-foreground">default 50</span>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <Input
                id={`meta-cap-${agent.id}`}
                type="number" min={0} step={1} inputMode="numeric"
                value={capDraft} onChange={(e) => setCapDraft(e.target.value)}
                aria-label={`Daily Meta model cap for ${agent.name}`}
              />
              <Button type="submit" size="sm" variant="outline" className="min-h-10">Save cap</Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground" role="status">
              Meta today: <span className="font-medium text-foreground">{usage.data ?? "…"}</span> / {agent.meta_model_daily_cap} calls (UTC)
            </p>
          </form>
        </div>

        <RemoteAccess agentId={agent.id} agentName={agent.name} servers={remoteServers} onChange={onRemoteGrant} onFiles={onRemoteFiles} onInstructions={onRemoteInstructions} />
      </div>

      <footer className="flex flex-wrap gap-2 border-t p-3">
        {agent.revoked ? (
          <Button size="sm" variant="outline" className="min-h-10" onClick={() => onUpdate({ revoked: false })}><ShieldCheck /> Restore access</Button>
        ) : (
          <ConfirmButton size="sm" variant="outline" className="min-h-10 text-destructive" title={`Revoke ${agent.name}?`} body="It's cut off immediately from the hub, its dashboard and every tool. You can restore access later." confirmLabel="Revoke" onConfirm={() => onUpdate({ revoked: true })}><ShieldOff /> Revoke</ConfirmButton>
        )}
        <Button size="sm" variant="ghost" className="min-h-10" onClick={onDelete}><Trash2 /> Remove</Button>
      </footer>
    </article>
  );
}

export function RemoteAccess({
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
                {g && s.kind === "rest" && <ReadOnlyToggle agentId={agentId} agentName={agentName} serverId={s.id} serverName={s.name} methods={g.allowed_methods} />}
                {g && (
                  <label className="mt-2 flex min-h-9 cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <Switch checked={g.allow_files} onCheckedChange={(v) => onFiles(s.id, v)} aria-label={`Let ${agentName} send my files to ${s.name}`} />
                    May send my files to this server
                  </label>
                )}
                {g && (
                  <label className="mt-1 flex min-h-9 cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <Switch checked={g.allow_instructions} onCheckedChange={(v) => onInstructions(s.id, v)} aria-label={`Let ${agentName} read instructions from ${s.name}`} />
                    May read instructions from this server
                  </label>
                )}
                {g && allowed !== null && allowed !== undefined && (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {s.tools.map((t) => {
                      const on = allowed.includes(t.name);
                      return (
                        <li key={t.name}>
                          <label className={cn("flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono text-[11px]", on ? "border-primary/50 bg-primary/10 text-primary" : "text-muted-foreground")}>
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

function ReadOnlyToggle({ agentId, agentName, serverId, serverName, methods }: { agentId: string; agentName: string; serverId: string; serverName: string; methods: string[] | null }) {
  const qc = useQueryClient();
  const readOnly = methods !== null && !methods.some((m) => m !== "GET" && m !== "HEAD");
  const mut = useMutation({
    mutationFn: async (on: boolean) => {
      const { error } = await supabase.from("agent_remote_grants").update({ allowed_methods: on ? ["GET", "HEAD"] : null }).eq("agent_id", agentId).eq("server_id", serverId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["remote-servers"] }),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <label className="mt-2 flex min-h-9 cursor-pointer items-center gap-2 text-xs text-muted-foreground">
      <Switch checked={readOnly} onCheckedChange={(v) => mut.mutate(v)} aria-label={`Limit ${agentName} to read-only requests on ${serverName}`} />
      Read-only requests (GET) only
    </label>
  );
}
