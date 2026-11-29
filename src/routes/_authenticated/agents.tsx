import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useWebMCP } from "use-webmcp-tool";
import { Bot, ChevronRight, KeyRound, Network, Plug, Sparkles } from "lucide-react";
import { agentsQuery, remoteServersQuery, secretsQuery } from "@/lib/hub-queries";
import { pageHead } from "@/lib/head";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";
import { PageHeader, EmptyState } from "@/components/hub/AppShell";
import { ACCESS_LABEL } from "@/components/hub/AgentEditor";
import { Timestamp } from "@/components/hub/Timestamp";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/agents")({
  head: () => pageHead("Agents", "Identities and permissions for every AI agent connected to your hub."),
  loader: ({ context }) =>
    Promise.all([context.queryClient.ensureQueryData(agentsQuery), context.queryClient.ensureQueryData(secretsQuery), context.queryClient.ensureQueryData(remoteServersQuery)]),
  component: AgentsPage,
});

function AgentsPage() {
  const { data: agents } = useSuspenseQuery(agentsQuery);
  const { data: remoteServers } = useSuspenseQuery(remoteServersQuery);
  const serverCount = (id: string) => remoteServers.filter((s) => s.agent_remote_grants.some((g) => g.agent_id === id)).length;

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
        description="Each agent has its own identity. Open one to set what it can touch, or cut it off instantly."
        actions={<Button asChild size="sm" variant="outline" className="min-h-10"><Link to="/connect"><Plug /> Connect an agent</Link></Button>}
      />
      {agents.length === 0 ? (
        <EmptyState icon={Bot} title="No agents connected" body="When an AI client connects to your MCP server and you approve it, it shows up here with its own permissions." action={<Button asChild size="sm"><Link to="/connect"><Plug /> See how to connect</Link></Button>} />
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {agents.map((a) => (
            <li key={a.id}>
              <Link
                to="/agents/$agentId"
                params={{ agentId: a.id }}
                className={cn("grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 transition-colors hover:bg-secondary/40", a.revoked && "opacity-70")}
              >
                <div className={cn("flex size-10 items-center justify-center rounded-md border", a.revoked ? "text-destructive" : "text-primary")}>
                  <Bot className="size-4" />
                </div>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 truncate font-medium">
                    {a.name}
                    <span className={cn("rounded-full border px-1.5 py-0.5 font-mono text-[10px]", a.revoked ? "border-destructive/40 text-destructive" : "border-success/40 text-success")}>
                      {a.revoked ? "REVOKED" : "ACTIVE"}
                    </span>
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span>{ACCESS_LABEL[a.file_access as keyof typeof ACCESS_LABEL] ?? a.file_access}</span>
                    <span className="inline-flex items-center gap-1"><KeyRound className="size-3" />{a.secret_grants.length}</span>
                    <span className="inline-flex items-center gap-1"><Network className="size-3" />{serverCount(a.id)}</span>
                    {a.allow_meta_model && <span className="inline-flex items-center gap-1"><Sparkles className="size-3" />Meta</span>}
                    <span>Seen {a.last_seen_at ? <Timestamp iso={a.last_seen_at} /> : "never"}</span>
                  </p>
                </div>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
