import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Activity, ArrowUpRight, Bot, FileStack, KeyRound, Plug, Upload } from "lucide-react";
import { activityQuery, agentsQuery, authFailuresQuery, filesQuery, formatBytes, secretsQuery } from "@/lib/hub-queries";
import { PageHeader, EmptyState } from "@/components/hub/AppShell";
import { ActivityList } from "@/components/hub/ActivityList";
import { Button } from "@/components/ui/button";
import { mergeActivity } from "@/lib/activity-merge";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => pageHead("Overview", "Everything your AI agents can reach, at a glance."),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(filesQuery),
      context.queryClient.ensureQueryData(secretsQuery),
      context.queryClient.ensureQueryData(agentsQuery),
      context.queryClient.ensureQueryData(activityQuery(200)),
      context.queryClient.ensureQueryData(authFailuresQuery),
    ]),
  component: Dashboard,
});

function Dashboard() {
  const { data: files } = useSuspenseQuery(filesQuery);
  const { data: secrets } = useSuspenseQuery(secretsQuery);
  const { data: agents } = useSuspenseQuery(agentsQuery);
  const { data: activity } = useSuspenseQuery(activityQuery(200));
  const { data: failures } = useSuspenseQuery(authFailuresQuery);
  const recent = mergeActivity(activity, failures);
  const dayAgo = Date.now() - 86_400_000;
  const calls24h = activity.filter((a) => new Date(a.created_at).getTime() > dayAgo).length;
  const active = agents.filter((a) => !a.revoked).length;
  const totalBytes = files.reduce((s, f) => s + f.size_bytes, 0);

  const stats = [
    { label: "Files", value: files.length, sub: formatBytes(totalBytes), icon: FileStack, to: "/files" as const },
    { label: "Secrets", value: secrets.length, sub: "encrypted at rest", icon: KeyRound, to: "/secrets" as const },
    { label: "Agents", value: active, sub: `${agents.length - active} revoked`, icon: Bot, to: "/agents" as const },
    { label: "Calls · 24h", value: calls24h, sub: `${failures.filter((f) => new Date(f.created_at).getTime() > dayAgo).length} failed sign-ins · 24h`, icon: Activity, to: "/activity" as const },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Control plane"
        title="Overview"
        description="Files, secrets and agent identities exposed through your MCP server."
        actions={
          <>
            <Button asChild variant="outline" size="sm"><Link to="/files"><Upload /> Upload file</Link></Button>
            <Button asChild variant="outline" size="sm"><Link to="/secrets"><KeyRound /> Add secret</Link></Button>
            <Button asChild size="sm"><Link to="/connect"><Plug /> Connect agent</Link></Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} to={s.to} className="group rounded-lg border bg-card p-4 transition-colors hover:border-primary/40">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="font-mono text-[11px] uppercase tracking-wider">{s.label}</span>
              <s.icon className="size-4 group-hover:text-primary" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums sm:mt-3 sm:text-3xl">{s.value}</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">{s.sub}</p>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 sm:mt-10 sm:gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <span className="pulse-dot size-1.5 rounded-full bg-primary" /> Live agent activity
            </h2>
            <Link to="/activity" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              All activity <ArrowUpRight className="size-3" />
            </Link>
          </div>
          {recent.length ? (
            <ActivityList rows={recent.slice(0, 8)} />
          ) : (
            <EmptyState icon={Activity} title="No agent calls yet" body="Once an agent connects and uses a tool, every call shows up here." />
          )}
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold">Agents</h2>
          {agents.length ? (
            <ul className="space-y-2">
              {agents.slice(0, 6).map((a) => (
                <li key={a.id}>
                  <Link to="/agents/$agentId" params={{ agentId: a.id }} className="grid min-h-12 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg border bg-card px-3 py-2.5 hover:border-primary/40">
                    <Bot className="size-4 text-muted-foreground" />
                    <span className="truncate text-sm">{a.name}</span>
                    <span className={a.revoked ? "font-mono text-[10px] text-destructive" : "font-mono text-[10px] text-success"}>
                      {a.revoked ? "REVOKED" : "ACTIVE"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">
              No agents yet. <Link to="/connect" className="text-primary hover:underline">Connect one</Link>.
            </div>
          )}
        </section>
      </div>
    </>
  );
}
