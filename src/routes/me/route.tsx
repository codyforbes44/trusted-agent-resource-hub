import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { Activity, FileStack, KeyRound, LayoutDashboard, Plug, ShieldOff, Wrench } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { HubShell, type NavItem } from "@/components/hub/HubShell";
import { dashboardAccess } from "@/lib/agent-dashboard-rules";
import { myAgentQuery } from "@/lib/agent-queries";

const NAV: readonly NavItem[] = [
  { to: "/me", label: "Overview", icon: LayoutDashboard, exact: true },
  { to: "/me/files", label: "Files", icon: FileStack },
  { to: "/me/secrets", label: "Secrets", icon: KeyRound },
  { to: "/me/tools", label: "Tools", icon: Wrench },
  { to: "/me/activity", label: "Activity", icon: Activity },
  { to: "/me/connect", label: "Connect", icon: Plug },
];
const PRIMARY = ["/me", "/me/files", "/me/tools", "/me/activity"];

export const Route = createFileRoute("/me")({
  ssr: false,
  beforeLoad: async ({ location, context }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/login", search: { next: location.href } });
    const { data: isOwner } = await supabase.rpc("is_owner");
    if (isOwner) throw redirect({ to: "/dashboard" });
    const agent = await context.queryClient.fetchQuery(myAgentQuery(data.user.id));
    return { email: data.user.email ?? "", agent, access: dashboardAccess(false, agent) };
  },
  head: () => ({ meta: [{ title: "My agent dashboard" }, { name: "robots", content: "noindex" }] }),
  component: AgentLayout,
});

function AgentLayout() {
  const { email, agent, access } = Route.useRouteContext();
  if (access !== "agent" || !agent) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-4">
        <div className="max-w-sm text-center">
          <ShieldOff className="mx-auto mb-4 size-8 text-warning" />
          <h1 className="text-lg font-semibold">{access === "revoked" ? "Your access was revoked" : `Signed in as ${email}`}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {access === "revoked"
              ? "The hub owner has turned off this agent account. Nothing is available until they turn it back on."
              : "This account isn't linked to an agent, so there's nothing to show here."}
          </p>
          <Button className="mt-6 min-h-10" variant="outline" onClick={() => supabase.auth.signOut().then(() => location.assign("/login"))}>
            Sign out
          </Button>
        </div>
      </main>
    );
  }
  return (
    <HubShell email={email} role={`agent · ${agent.name}`} title="My agent dashboard" nav={NAV} primary={PRIMARY}>
      <Outlet />
    </HubShell>
  );
}
