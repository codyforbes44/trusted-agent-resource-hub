import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/hub/AppShell";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/login", search: { next: location.href } });
    const { data: isOwner } = await supabase.rpc("is_owner");
    if (!isOwner) {
      const { data: agent } = await supabase.from("agents").select("id").eq("user_id", data.user.id).maybeSingle();
      if (agent) throw redirect({ to: "/me" });
    }
    return { email: data.user.email ?? "", isOwner: !!isOwner };
  },
  component: Layout,
});

function Layout() {
  const { email, isOwner } = Route.useRouteContext();
  if (!isOwner) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-sm text-center">
          <ShieldAlert className="mx-auto mb-4 size-8 text-warning" />
          <h1 className="text-lg font-semibold">Signed in as {email}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Only the hub owner can manage resources here. If this is an agent account, connect your AI assistant to the hub's MCP address and sign in with it there; you'll get exactly what the owner granted.
          </p>
          <Button className="mt-6" variant="outline" onClick={() => supabase.auth.signOut()}>
            Sign out
          </Button>
        </div>
      </main>
    );
  }
  return (
    <AppShell email={email}>
      <Outlet />
    </AppShell>
  );
}
