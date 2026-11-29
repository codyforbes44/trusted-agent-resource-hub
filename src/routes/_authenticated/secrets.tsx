import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { useWebMCP } from "use-webmcp-tool";
import { Timestamp } from "@/components/hub/Timestamp";
import { Bot, Copy, Eye, EyeOff, KeyRound, Loader2, Plus, RotateCw, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { agentsQuery, secretsQuery, type SecretRow } from "@/lib/hub-queries";
import { createSecret, revealSecret, updateSecretValue } from "@/lib/vault.functions";
import { pageHead } from "@/lib/head";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";
import { PageHeader, EmptyState } from "@/components/hub/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isProtectedSecret } from "@/lib/secret-rules";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/secrets")({
  validateSearch: (s: Record<string, unknown>): { q?: string } => (typeof s["q"] === "string" && s["q"] ? { q: s["q"] } : {}),
  head: () => pageHead("Secrets", "Encrypted secrets your agents can read only when you allow it."),
  loader: ({ context }) =>
    Promise.all([context.queryClient.ensureQueryData(secretsQuery), context.queryClient.ensureQueryData(agentsQuery)]),
  component: SecretsPage,
});

function SecretsPage() {
  const { data: secrets } = useSuspenseQuery(secretsQuery);
  const { data: agents } = useSuspenseQuery(agentsQuery);
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [rotating, setRotating] = useState<SecretRow | null>(null);
  const [deleting, setDeleting] = useState<SecretRow | null>(null);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const reveal = useServerFn(revealSecret);
  const { q = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const needle = q.trim().toLowerCase();
  const shownSecrets = needle ? secrets.filter((s) => `${s.name} ${s.description ?? ""}`.toLowerCase().includes(needle)) : secrets;

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["secrets"] }), qc.invalidateQueries({ queryKey: ["agents"] })]);

  const toggleGrant = useMutation({
    mutationFn: async ({ secretId, agentId, on }: { secretId: string; agentId: string; on: boolean }) => {
      if (on) {
        const { data: u } = await supabase.auth.getUser();
        const { error } = await supabase.from("secret_grants").insert({ secret_id: secretId, agent_id: agentId, owner_id: u.user!.id });
        if (error) throw error;
      } else {
        const { error } = await supabase.from("secret_grants").delete().eq("secret_id", secretId).eq("agent_id", agentId);
        if (error) throw error;
      }
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("secrets").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await refresh();
      toast.success("Secret deleted");
    },
  });

  async function toggleReveal(s: SecretRow) {
    if (revealed[s.id] !== undefined) {
      setRevealed(({ [s.id]: _, ...rest }) => rest);
      return;
    }
    try {
      const { value } = await reveal({ data: { id: s.id } });
      setRevealed((r) => ({ ...r, [s.id]: value }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not reveal");
    }
  }

  useWebMCP({
    name: "list_secret_names",
    description: "List the names of secrets in the vault and which agents may read each. Values are never included.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: () =>
      runWebMCPTool("list_secret_names", () =>
        secrets.length === 0
          ? "No secrets."
          : secrets
              .map((s) => {
                const names = s.secret_grants.map((g) => agents.find((a) => a.id === g.agent_id)?.name).filter(Boolean);
                return `${s.name}: ${names.length ? names.join(", ") : "no agents"}`;
              })
              .join("\n"),
      ),
  });

  return (
    <>
      <PageHeader
        eyebrow="Vault"
        title="Secrets"
        description="Values are encrypted at rest. An agent can fetch a secret only after you grant it access to that secret."
        actions={<Button size="sm" onClick={() => setAdding(true)}><Plus /> Add secret</Button>}
      />

      {secrets.length === 0 ? (
        <EmptyState icon={KeyRound} title="Vault is empty" body="Store API keys, tokens and credentials here, then choose which agents may read each one." action={<Button size="sm" onClick={() => setAdding(true)}><Plus /> Add a secret</Button>} />
      ) : (
        <>
        {secrets.length > 5 && (
          <Input
            type="search" aria-label="Search secrets" placeholder="Search secrets" className="mb-3 h-10 sm:max-w-sm" value={q}
            onChange={(e) => navigate({ search: e.target.value ? { q: e.target.value } : {}, replace: true })}
          />
        )}
        {shownSecrets.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No secrets match.</p>}
        <ul className="space-y-2">
          {shownSecrets.map((s) => {
            const granted = new Set(s.secret_grants.map((g) => g.agent_id));
            const value = revealed[s.id];
            return (
              <li key={s.id} className="rounded-lg border bg-card p-4">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <p className="flex min-w-0 items-center gap-2 font-mono text-sm font-medium"><span className="truncate">{s.name}</span>{isProtectedSecret(s.name) && <span className="shrink-0 rounded-full border border-warning/40 px-1.5 py-0.5 font-sans text-[10px] text-warning">Protected</span>}</p>
                    {s.description && <p className="mt-0.5 truncate text-xs text-muted-foreground">{s.description}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button variant="ghost" size="icon" className="size-10" aria-label={value !== undefined ? `Hide ${s.name}` : `Reveal ${s.name}`} onClick={() => toggleReveal(s)}>
                      {value !== undefined ? <EyeOff /> : <Eye />}
                    </Button>
                    <Button variant="ghost" size="icon" className="size-10" aria-label={`Rotate ${s.name}`} onClick={() => setRotating(s)}><RotateCw /></Button>
                    <Button variant="ghost" size="icon" className="size-10" aria-label={`Delete ${s.name}`} onClick={() => setDeleting(s)}><Trash2 /></Button>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md bg-background px-3 py-2">
                  <code className="truncate font-mono text-xs text-muted-foreground">{value ?? "••••••••••••••••••••••••"}</code>
                  {value !== undefined && (
                    <button aria-label="Copy value" className="text-muted-foreground hover:text-foreground" onClick={() => { navigator.clipboard.writeText(value); toast.success("Copied"); }}>
                      <Copy className="size-3.5" />
                    </button>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" size="sm"><Bot /> {granted.size ? `${granted.size} agent${granted.size === 1 ? "" : "s"} allowed` : "No agents allowed"}</Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-72">
                      <p className="mb-2 text-xs font-medium">Agents that may read {s.name}</p>
                      {agents.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No agents have connected yet.</p>
                      ) : (
                        <ul className="space-y-1">
                          {agents.map((a) => (
                            <li key={a.id}>
                              <label className="flex items-center gap-2 rounded px-1 py-1.5 text-sm hover:bg-accent">
                                <Checkbox
                                  checked={granted.has(a.id)}
                                  onCheckedChange={(v) => toggleGrant.mutate({ secretId: s.id, agentId: a.id, on: v === true })}
                                />
                                <span className="truncate">{a.name}</span>
                                {a.revoked && <span className="ml-auto font-mono text-[10px] text-destructive">revoked</span>}
                              </label>
                            </li>
                          ))}
                        </ul>
                      )}
                    </PopoverContent>
                  </Popover>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    <Timestamp iso={s.updated_at} prefix="updated" />
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
        </>
      )}

      <AddSecretDialog open={adding} onOpenChange={setAdding} onDone={refresh} />
      <RotateDialog secret={rotating} onClose={() => { if (rotating) setRevealed(({ [rotating.id]: _, ...rest }) => rest); setRotating(null); }} onDone={refresh} />

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Agents lose access immediately. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleting && remove.mutate(deleting.id)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function AddSecretDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => Promise<unknown> }) {
  const create = useServerFn(createSecret);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [description, setDescription] = useState("");
  const m = useMutation({
    mutationFn: () => create({ data: { name, value, ...(description.trim() ? { description: description.trim() } : {}) } }),
    onSuccess: async () => {
      await onDone();
      toast.success("Secret saved");
      setName(""); setValue(""); setDescription("");
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add secret</DialogTitle>
          <DialogDescription>Stored encrypted. No agent can read it until you allow one.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="s-name">Name</Label>
            <Input id="s-name" className="font-mono" placeholder="OPENAI_API_KEY" value={name} onChange={(e) => setName(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_"))} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-value">Value</Label>
            <Textarea id="s-value" className="font-mono" rows={3} value={value} onChange={(e) => setValue(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-desc">Description (optional, visible to allowed agents)</Label>
            <Input id="s-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <Button type="submit" disabled={m.isPending}>{m.isPending && <Loader2 className="animate-spin" />} Save secret</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RotateDialog({ secret, onClose, onDone }: { secret: SecretRow | null; onClose: () => void; onDone: () => Promise<unknown> }) {
  const update = useServerFn(updateSecretValue);
  const [value, setValue] = useState("");
  const m = useMutation({
    mutationFn: () => update({ data: { id: secret!.id, value } }),
    onSuccess: async () => {
      await onDone();
      toast.success("Secret rotated");
      setValue("");
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={!!secret} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rotate {secret?.name}</DialogTitle>
          <DialogDescription>Replace the stored value. Allowed agents get the new value on their next request.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-4">
          <Textarea className="font-mono" rows={3} placeholder="New value" value={value} onChange={(e) => setValue(e.target.value)} required />
          <Button type="submit" disabled={m.isPending}>{m.isPending && <Loader2 className="animate-spin" />} Save new value</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
