import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy, KeySquare, Plus, ShieldOff, TriangleAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { agentsQuery, hubApiKeysQuery, type HubApiKeyRow } from "@/lib/hub-queries";
import { createHubApiKey } from "@/lib/hub-api-keys.functions";
import { HUB_API_ACTIONS, hubKeyRefusal } from "@/lib/hub-api-rules";
import { pageHead } from "@/lib/head";
import { PageHeader, EmptyState } from "@/components/hub/AppShell";
import { ConfirmButton } from "@/components/hub/blocks";
import { Timestamp } from "@/components/hub/Timestamp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/api-keys")({
  head: () => pageHead("API keys", "Full access API keys that let outside apps use your hub."),
  loader: ({ context }) => context.queryClient.ensureQueryData(hubApiKeysQuery),
  component: ApiKeysPage,
});

function copy(text: string) {
  void navigator.clipboard.writeText(text).then(() => toast.success("Copied"));
}

function ApiKeysPage() {
  const { data: keys } = useSuspenseQuery(hubApiKeysQuery);
  const { data: agents } = useQuery(agentsQuery);
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [endpoint, setEndpoint] = useState("/api/public/hub");
  useEffect(() => {
    setEndpoint(`${window.location.origin}/api/public/hub`);
  }, []);

  const revoke = useMutation({
    mutationFn: async (k: HubApiKeyRow) => {
      const { error } = await supabase.from("hub_api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", k.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Key revoked"); void qc.invalidateQueries({ queryKey: ["hub-api-keys"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const link = useMutation({
    mutationFn: async ({ id, agentId }: { id: string; agentId: string | null }) => {
      const { error } = await supabase.from("hub_api_keys").update({ agent_id: agentId }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Linked agent updated"); void qc.invalidateQueries({ queryKey: ["hub-api-keys"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
      <PageHeader
        eyebrow="Access"
        title="API keys"
        description="A key gives an outside app or script full access to your hub: files, secret values, remote servers and activity. Server-only secrets stay blocked."
        actions={<Button size="sm" onClick={() => setCreating(true)}><Plus /> Create key</Button>}
      />
      <section className="mb-6 rounded-lg border bg-card p-4 text-xs">
        <p className="mb-2 font-medium">How to use a key</p>
        <pre className="overflow-x-auto rounded-md bg-muted/50 p-3 font-mono text-[11px]">{`curl -X POST ${endpoint} \\
  -H "Authorization: Bearer hub_…" \\
  -H "Content-Type: application/json" \\
  -d '{"action":"list_files"}'`}</pre>
        <p className="mt-2 text-muted-foreground">Actions: {HUB_API_ACTIONS.join(", ")}. Every call shows in Activity as “api key: name”. Up to 120 calls a minute per key.</p>
      </section>
      {keys.length === 0 ? (
        <EmptyState icon={KeySquare} title="No API keys yet" body="Create a key for an app or script that should reach your hub without signing in." action={<Button size="sm" onClick={() => setCreating(true)}><Plus /> Create key</Button>} />
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {keys.map((k) => {
            const refusal = hubKeyRefusal(k);
            return (
              <li key={k.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{k.name}</p>
                  <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="font-mono">{k.prefix}…</span>
                    <span className={refusal ? "text-destructive" : "text-primary"}>{refusal ? (k.revoked_at ? "Revoked" : "Expired") : "Active"}</span>
                    {k.expires_at && !k.revoked_at && <Timestamp iso={k.expires_at} prefix="expires" />}
                    {k.last_used_at ? <Timestamp iso={k.last_used_at} prefix="last used" /> : <span>never used</span>}
                  </p>
                  <div className="mt-2 max-w-60">
                    <Select value={k.agent_id ?? "none"} disabled={link.isPending} onValueChange={(v) => link.mutate({ id: k.id, agentId: v === "none" ? null : v })}>
                      <SelectTrigger className="h-9 w-full text-xs" aria-label={`Linked agent for ${k.name}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No linked agent</SelectItem>
                        {(agents ?? []).map((a) => <SelectItem key={a.id} value={a.id}>Agent: {a.name}{a.revoked ? " (revoked)" : ""}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {!k.revoked_at && (
                  <ConfirmButton size="sm" variant="ghost" className="min-h-10" title={`Revoke ${k.name}?`} body="Apps using this key lose access on their next call. This can't be undone." confirmLabel="Revoke" pending={revoke.isPending && revoke.variables?.id === k.id} onConfirm={() => revoke.mutate(k)}>
                    <ShieldOff /> Revoke
                  </ConfirmButton>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {creating && <CreateDialog onClose={() => setCreating(false)} onCreated={(key) => { setCreating(false); setNewKey(key); void qc.invalidateQueries({ queryKey: ["hub-api-keys"] }); }} />}
      <Dialog open={!!newKey} onOpenChange={(o) => !o && setNewKey(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Copy your new key</DialogTitle>
            <DialogDescription>This is the only time it is shown. Anyone with it has full access to your hub.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <Input readOnly value={newKey ?? ""} className="font-mono text-xs" aria-label="New API key" onFocus={(e) => e.currentTarget.select()} />
            <Button variant="outline" onClick={() => newKey && copy(newKey)}><Copy /> Copy</Button>
          </div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground"><TriangleAlert className="size-3.5 shrink-0" /> Store it in the other app's secret settings, never in code.</p>
          <DialogFooter><Button onClick={() => setNewKey(null)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function CreateDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (key: string) => void }) {
  const create = useServerFn(createHubApiKey);
  const [name, setName] = useState("");
  const [days, setDays] = useState<"30" | "90" | "never">("90");
  const mut = useMutation({
    mutationFn: () => create({ data: { name, days: days === "never" ? null : days === "30" ? 30 : 90 } }),
    onSuccess: (r) => onCreated(r.key),
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create full access key</DialogTitle>
          <DialogDescription>Name it after the app that will use it.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); mut.mutate(); }}>
          <div className="space-y-1.5"><Label htmlFor="key-name">Name</Label><Input id="key-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Home automation" required maxLength={80} /></div>
          <div className="space-y-1.5">
            <Label htmlFor="key-expiry">Expires</Label>
            <Select value={days} onValueChange={(v) => setDays(v as "30" | "90" | "never")}>
              <SelectTrigger id="key-expiry" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="30">In 30 days</SelectItem>
                <SelectItem value="90">In 90 days</SelectItem>
                <SelectItem value="never">Never</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={mut.isPending}>{mut.isPending ? "Creating…" : "Create key"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
