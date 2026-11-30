import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { FileStack, KeyRound, Network, Phone, Sparkles } from "lucide-react";
import { AgentAvatar } from "@/components/hub/AgentAvatar";
import { Button } from "@/components/ui/button";
import { useAgentCall } from "@/components/console/useAgentCall";
import { CopyCallLink } from "@/components/console/CopyCallLink";
import { PageHeader } from "@/components/hub/AppShell";
import { Section } from "@/components/hub/blocks";
import { Timestamp } from "@/components/hub/Timestamp";
import { Badge } from "@/components/ui/badge";
import { fileActions } from "@/lib/agent-dashboard-rules";
import { myFilesQuery, mySecretsQuery, myToolsQuery } from "@/lib/agent-queries";

const OLD_TABS = ["files", "secrets", "tools", "activity", "connect"] as const;

export const Route = createFileRoute("/me/")({
  // Old /me?tab=files links go to the page that replaced the tab.
  beforeLoad: ({ search }) => {
    const tab = (search as Record<string, unknown>)["tab"];
    const hit = OLD_TABS.find((t) => t === tab);
    if (hit) throw redirect({ to: `/me/${hit}`, replace: true });
  },
  head: () => ({ meta: [{ title: "Overview · My agent dashboard" }] }),
  component: Overview,
});

function Overview() {
  const { agent } = Route.useRouteContext();
  const secrets = useQuery(mySecretsQuery);
  const tools = useQuery(myToolsQuery);
  const fa = fileActions(agent?.file_access ?? "none");
  const files = useQuery({ ...myFilesQuery, enabled: fa.read });
  const call = useAgentCall(agent);
  if (!agent) return null;

  const stats = [
    { to: "/me/files", icon: FileStack, label: "Files", value: fa.write ? "Read & write" : fa.read ? "Read only" : "No access", sub: fa.read ? `${files.data?.length ?? "…"} visible` : "Ask the owner" },
    { to: "/me/secrets", icon: KeyRound, label: "Secrets", value: `${secrets.data?.length ?? "…"}`, sub: "granted to you" },
    { to: "/me/tools", icon: Network, label: "Remote servers", value: `${tools.data?.length ?? "…"}`, sub: "granted to you" },
    { to: "/me/tools", icon: Sparkles, label: "Meta model", value: agent.allow_meta_model ? "Allowed" : "Off", sub: "set by the owner" },
  ] as const;

  return (
    <>
      <PageHeader eyebrow="Agent" title={`Hi, ${agent.name}`} description="Everything the owner has granted you, in one place. Only the owner can change these." />
      <section aria-label="Voice call" className="mb-4 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-lg border bg-card p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
        <AgentAvatar agent={agent} size="lg" />
        <div className="min-w-0">
          <p className="font-semibold">Talk by voice</p>
          <p className="text-xs text-muted-foreground">A live call as {agent.name}, using only what you're granted. Every call is logged.</p>
        </div>
        <div className="col-span-2 flex gap-2 sm:col-span-1">
          <CopyCallLink agentId={agent.id} iconOnly />
          <Button onClick={call.start} disabled={call.busy} className="min-h-10 flex-1 sm:flex-none">
            <Phone className="size-4" /> Call
          </Button>
        </div>
      </section>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} to={s.to} className="rounded-lg border bg-card p-4 transition-colors hover:border-primary/60">
            <s.icon className="mb-2 size-4 text-primary" />
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className="mt-0.5 truncate text-lg font-semibold">{s.value}</p>
            <p className="truncate text-xs text-muted-foreground">{s.sub}</p>
          </Link>
        ))}
      </div>
      <Section title="Status" className="mt-4">
        <dl className="grid gap-2 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-muted-foreground">Status</dt><dd><Badge>Active</Badge></dd></div>
          <div><dt className="text-xs text-muted-foreground">Created</dt><dd><Timestamp iso={agent.created_at} /></dd></div>
          <div><dt className="text-xs text-muted-foreground">Last seen</dt><dd>{agent.last_seen_at ? <Timestamp iso={agent.last_seen_at} /> : "never"}</dd></div>
        </dl>
      </Section>
      {call.overlay}
    </>
  );
}
