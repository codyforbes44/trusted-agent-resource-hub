import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useWebMCP } from "use-webmcp-tool";
import { Activity, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { activityQuery, authFailuresQuery } from "@/lib/hub-queries";
import { mergeSearch } from "@/lib/search";
import { pageHead } from "@/lib/head";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";
import { PageHeader, EmptyState } from "@/components/hub/AppShell";
import { ActivityList } from "@/components/hub/ActivityList";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/activity")({
  validateSearch: (s: Record<string, unknown>): { agent?: string; tool?: string } => {
    const out: { agent?: string; tool?: string } = {};
    if (typeof s["agent"] === "string") out.agent = s["agent"];
    if (typeof s["tool"] === "string") out.tool = s["tool"];
    return out;
  },
  head: () => pageHead("Activity", "Audit log of every tool call your agents made."),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(activityQuery(500)), context.queryClient.ensureQueryData(authFailuresQuery)]),
  component: ActivityPage,
});

const ALL = "__all";
const AUTH = "__auth";

function ActivityPage() {
  const { data } = useSuspenseQuery(activityQuery(500));
  const { data: failures } = useSuspenseQuery(authFailuresQuery);
  const { agent, tool } = Route.useSearch();
  const showAuth = tool === AUTH;
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const agents = Array.from(new Set(data.map((d) => d.agent_name ?? "Unknown agent"))).sort();
  const tools = Array.from(new Set(data.map((d) => d.tool))).sort();
  const visible = data.filter((d) => (!agent || (d.agent_name ?? "Unknown agent") === agent) && (!tool || d.tool === tool));

  const clear = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("activity_log").delete().gte("created_at", "1970-01-01");
      if (error) throw error;
      const { error: e2 } = await supabase.from("mcp_auth_failures").delete().gte("created_at", "1970-01-01");
      if (e2) throw e2;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["activity"] });
      await qc.invalidateQueries({ queryKey: ["auth-failures"] });
      toast.success("Activity cleared");
    },
  });

  useWebMCP({
    name: "list_visible_activity",
    description: "List the agent activity entries currently shown, respecting the agent and tool filters (most recent 50).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: () =>
      runWebMCPTool("list_visible_activity", () =>
        visible.length === 0
          ? "No activity shown."
          : visible.slice(0, 50).map((r) => `${r.created_at} ${r.ok ? "ok" : "denied"} ${r.agent_name ?? "?"} ${r.tool}${r.resource ? " " + r.resource : ""}`).join("\n"),
      ),
  });

  return (
    <>
      <PageHeader
        eyebrow="Audit"
        title="Activity"
        description="Every tool call by every agent, including denied attempts. Refreshes every 10 seconds."
        actions={(data.length > 0 || failures.length > 0) && <Button size="sm" variant="outline" onClick={() => setConfirm(true)}><Trash2 /> Clear log</Button>}
      />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:flex">
        <Select value={agent ?? ALL} onValueChange={(v) => navigate({ to: ".", search: (p) => mergeSearch(p, { agent: v === ALL ? undefined : v }) })}>
          <SelectTrigger className="sm:w-56" aria-label="Filter by agent"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All agents</SelectItem>
            {agents.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={tool ?? ALL} onValueChange={(v) => navigate({ to: ".", search: (p) => mergeSearch(p, { tool: v === ALL ? undefined : v }) })}>
          <SelectTrigger className="sm:w-48" aria-label="Filter by tool"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All tools</SelectItem>
            <SelectItem value={AUTH}>Auth failures ({failures.length})</SelectItem>
            {tools.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {showAuth ? (
        failures.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No failed agent sign-ins.</p>
        ) : (
          <ActivityList
            rows={failures.map((f) => ({
              id: f.id,
              agent_name: f.client_id ?? f.account ?? "Unidentified caller",
              tool: f.reason,
              resource: f.client_id && f.account ? f.account : null,
              ok: false,
              detail: f.detail ?? "MCP sign-in rejected",
              created_at: f.created_at,
            }))}
          />
        )
      ) : data.length === 0 ? (
        <EmptyState icon={Activity} title="Nothing logged yet" body="Tool calls from connected agents will appear here in real time." />
      ) : visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">No entries match these filters.</p>
      ) : (
        <ActivityList rows={visible} />
      )}

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear the activity log?</AlertDialogTitle>
            <AlertDialogDescription>All logged agent calls are deleted. Agents and permissions stay as they are.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => clear.mutate()}>Clear</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
