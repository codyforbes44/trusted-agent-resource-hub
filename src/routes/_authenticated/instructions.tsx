import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { CheckCheck, Inbox, Loader2, Mail, MailOpen, ShieldCheck, ShieldAlert, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { allInstructionsQuery, type InstructionRow } from "@/lib/hub-queries";
import { instructionSourceLabel, isQuarantined, manualInstructionDefaults } from "@/lib/instruction-rules";
import { logOwnerAction } from "@/lib/owner-activity";
import { formatAbsoluteWhen } from "@/lib/when";
import { pageHead } from "@/lib/head";
import { PageHeader, EmptyState } from "@/components/hub/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/instructions")({
  head: () => pageHead("Instructions", "Approve or quarantine instructions before agents can read them."),
  loader: ({ context }) => context.queryClient.ensureQueryData(allInstructionsQuery),
  component: InstructionsPage,
});

const FILTERS = [
  { key: "all", label: "All" },
  { key: "quarantined", label: "Quarantined" },
  { key: "approved", label: "Approved" },
  { key: "unread", label: "Unread" },
] as const;
type Filter = (typeof FILTERS)[number]["key"];

const labelOf = (i: InstructionRow) => instructionSourceLabel({ source: i.source, serverName: i.remote_servers?.name });
const summaryOf = (i: InstructionRow) => `${labelOf(i)} · ${i.text.slice(0, 120)}`;

function InstructionsPage() {
  const { data } = useSuspenseQuery(allInstructionsQuery);
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>("all");
  const [draft, setDraft] = useState("");
  const [deleting, setDeleting] = useState<InstructionRow | null>(null);

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["remote-instructions"] });
    await qc.invalidateQueries({ queryKey: ["activity"] });
  };
  const visible = data.filter((i) =>
    filter === "all" ? true : filter === "quarantined" ? isQuarantined(i) : filter === "approved" ? !isQuarantined(i) : i.read_at === null,
  );
  const quarantined = data.filter(isQuarantined).length;

  const addManual = useMutation({
    mutationFn: async () => {
      const text = draft.trim();
      if (!text) throw new Error("Write the instruction first");
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const { error } = await supabase.from("remote_instructions")
        .insert({ owner_id: u.user.id, text, ...manualInstructionDefaults(new Date().toISOString(), u.user.id) });
      if (error) throw error;
      await logOwnerAction("manual instruction added", "Manual", text.slice(0, 200));
    },
    onSuccess: async () => { setDraft(""); await refresh(); toast.success("Manual instruction added — agents can read it now"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const act = useMutation({
    mutationFn: async ({ i, action }: { i: InstructionRow; action: "approve" | "quarantine" | "read" | "unread" | "delete" }) => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const now = new Date().toISOString();
      if (action === "delete") {
        const { error } = await supabase.from("remote_instructions").delete().eq("id", i.id);
        if (error) throw error;
      } else {
        const patch =
          action === "approve" ? { approved_at: now, approved_by: u.user.id }
          : action === "quarantine" ? { approved_at: null, approved_by: null }
          : action === "read" ? { read_at: now, read_by_agent_id: null }
          : { read_at: null, read_by_agent_id: null };
        const { error } = await supabase.from("remote_instructions").update(patch).eq("id", i.id);
        if (error) throw error;
      }
      const tool = {
        approve: "instruction approved",
        quarantine: "instruction quarantined",
        read: "instruction marked read",
        unread: "instruction marked unread",
        delete: "instruction deleted",
      }[action];
      await logOwnerAction(tool, summaryOf(i), i.id);
    },
    onSettled: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
      <PageHeader
        eyebrow="Resources"
        title="Instructions"
        description="Instructions from Ani, Zapier, or other remote servers stay quarantined — no agent can read them — until you approve them here. Manual instructions you enter are visible immediately."
      />

      <section className="mb-6 rounded-lg border bg-card p-4">
        <label htmlFor="manual-instruction" className="text-sm font-medium">Add a manual instruction</label>
        <p className="mt-0.5 text-xs text-muted-foreground">Entered by you, so agents can read it right away. It is logged in Activity.</p>
        <Textarea
          id="manual-instruction"
          className="mt-3"
          rows={3}
          maxLength={20000}
          placeholder="e.g. Check the storefront before the morning report."
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button className="mt-3" disabled={!draft.trim() || addManual.isPending} onClick={() => addManual.mutate()}>
          {addManual.isPending ? <Loader2 className="animate-spin" /> : <CheckCheck />} Add instruction
        </Button>
      </section>

      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs transition-colors",
              filter === f.key ? "border-primary/50 bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {f.label}{f.key === "quarantined" && quarantined > 0 ? ` (${quarantined})` : ""}
          </button>
        ))}
      </div>

      {data.length === 0 ? (
        <EmptyState icon={Inbox} title="No instructions yet" body="Remote servers can push instructions to the hub inbox, or you can add a manual one above. External instructions wait here for your approval." />
      ) : visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">No instructions match this filter.</p>
      ) : (
        <ul className="space-y-3">
          {visible.map((i) => {
            const held = isQuarantined(i);
            return (
              <li key={i.id} className={cn("rounded-lg border bg-card p-4", held && "border-warning/50")}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono text-[11px]">{labelOf(i)}</Badge>
                  {held ? (
                    <Badge variant="destructive"><ShieldAlert className="mr-1 size-3" /> Quarantined — agents cannot see this</Badge>
                  ) : (
                    <Badge variant="secondary"><ShieldCheck className="mr-1 size-3" /> Approved</Badge>
                  )}
                  <Badge variant="outline">{i.read_at ? `Read${i.agents?.name ? ` by ${i.agents.name}` : ""}` : "Unread"}</Badge>
                  <time dateTime={i.created_at} title={new Date(i.created_at).toString()} className="ml-auto font-mono text-[11px] text-muted-foreground" suppressHydrationWarning>
                    {formatAbsoluteWhen(i.created_at)}
                  </time>
                </div>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm">{i.text}</p>
                {i.approved_at && (
                  <p className="mt-2 font-mono text-[11px] text-muted-foreground" suppressHydrationWarning>Approved {formatAbsoluteWhen(i.approved_at)}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {held ? (
                    <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ i, action: "approve" })}><ShieldCheck /> Approve</Button>
                  ) : i.source !== "manual" ? (
                    <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ i, action: "quarantine" })}><ShieldAlert /> Re-quarantine</Button>
                  ) : null}
                  {i.read_at ? (
                    <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ i, action: "unread" })}><Mail /> Mark unread</Button>
                  ) : (
                    <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ i, action: "read" })}><MailOpen /> Mark read</Button>
                  )}
                  <Button size="sm" variant="ghost" className="text-destructive" disabled={act.isPending} onClick={() => setDeleting(i)}><Trash2 /> Delete</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this instruction?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting ? `${labelOf(deleting)} · ${formatAbsoluteWhen(deleting.created_at)} — ` : ""}it is removed for good. The deletion is logged in Activity.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (deleting) act.mutate({ i: deleting, action: "delete" }); setDeleting(null); }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
