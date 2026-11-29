import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { useState } from "react";
import { Bot, Hexagon, Loader2, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/.lovable/oauth/consent")({
  // SSR has no localStorage session and would redirect signed-in users.
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({
    authorization_id: typeof s["authorization_id"] === "string" ? s["authorization_id"] : "",
  }),
  head: () => ({ meta: [{ title: "Approve agent — Agent Resource Hub" }, { name: "robots", content: "noindex" }] }),
  beforeLoad: async ({ search, location }) => {
    if (!search.authorization_id) throw new Error("This connection link is missing its authorization id.");
    const { data } = await supabase.auth.getSession();
    const next = location.pathname + location.searchStr;
    if (!data.session) throw redirect({ to: "/login", search: { next } });
    const { data: isOwner } = await supabase.rpc("is_owner");
    if (!isOwner) throw new Error("Only the hub owner can approve agents.");
    return { email: data.session.user.email ?? "" };
  },
  loader: async ({ location }) => {
    const authorizationId = new URLSearchParams(location.search).get("authorization_id")!;
    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
    if (error) throw error;
    const d = data as { redirect_url?: string; redirect_to?: string; client?: { name?: string; client_name?: string; redirect_uri?: string } | null; redirect_uri?: string; scope?: string } | null;
    const immediate = d?.redirect_url ?? d?.redirect_to;
    if (immediate && !d?.client) {
      window.location.href = immediate;
      return null;
    }
    return d;
  },
  component: Consent,
  errorComponent: ConsentError,
});

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="bg-grid flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-lg border bg-card p-6">{children}</div>
    </main>
  );
}

function ConsentError({ error }: ErrorComponentProps) {
  return (
    <Shell>
      <h1 className="font-semibold">Could not load this connection request</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {error instanceof Error ? error.message : "The request may have expired."} Start the connection again from your AI client.
      </p>
    </Shell>
  );
}

function Consent() {
  const details = Route.useLoaderData();
  const { email } = Route.useRouteContext();
  const { authorization_id } = Route.useSearch();
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!details) return <Shell><Loader2 className="mx-auto animate-spin" /></Shell>;
  const clientName = details.client?.name ?? details.client?.client_name ?? "An AI client";
  const redirectUri = details.client?.redirect_uri ?? details.redirect_uri;
  let redirectHost = "";
  try { redirectHost = redirectUri ? new URL(redirectUri).host : ""; } catch { redirectHost = redirectUri ?? ""; }

  async function decide(approve: boolean) {
    setBusy(approve ? "approve" : "deny");
    setError(null);
    const { data, error } = approve
      ? await supabase.auth.oauth.approveAuthorization(authorization_id)
      : await supabase.auth.oauth.denyAuthorization(authorization_id);
    if (error) {
      setBusy(null);
      setError(error.message);
      return;
    }
    const r = data as { redirect_url?: string; redirect_to?: string } | null;
    const target = r?.redirect_url ?? r?.redirect_to;
    if (!target) {
      setBusy(null);
      setError("No redirect was returned. Try connecting again.");
      return;
    }
    window.location.href = target;
  }

  return (
    <Shell>
      <div className="mb-6 flex items-center justify-center gap-3">
        <div className="flex size-11 items-center justify-center rounded-md border"><Bot className="size-5" /></div>
        <div className="h-px w-8 bg-border" />
        <div className="flex size-11 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-glow"><Hexagon className="size-5" /></div>
      </div>
      <h1 className="text-center text-lg font-semibold">Connect {clientName} to Agent Resource Hub</h1>
      <p className="mt-2 text-center text-sm text-muted-foreground">This lets {clientName} use this hub as you.</p>

      <dl className="mt-6 space-y-3 rounded-md border bg-background p-4 text-sm">
        <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-2">
          <dt className="text-muted-foreground">Signed in as</dt>
          <dd className="truncate">{email}</dd>
        </div>
        {redirectHost && (
          <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-2">
            <dt className="text-muted-foreground">Returns to</dt>
            <dd className="truncate font-mono text-xs">{redirectHost}</dd>
          </div>
        )}
        <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-2">
          <dt className="text-muted-foreground">Shares</dt>
          <dd>Your basic profile and email address</dd>
        </div>
      </dl>

      <ul className="mt-4 space-y-1.5 text-sm text-muted-foreground">
        <li>• It appears under Agents with read access to files you made available.</li>
        <li>• It can read a secret only after you grant that secret to it.</li>
        <li>• Every call is logged, and you can revoke it at any time.</li>
      </ul>
      <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" /> This does not bypass this hub's permissions.
      </p>

      {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
      <div className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button variant="outline" className="h-11 sm:order-none order-2" disabled={!!busy} onClick={() => decide(false)}>
          {busy === "deny" && <Loader2 className="animate-spin" />} Cancel connection
        </Button>
        <Button className="h-11" disabled={!!busy} onClick={() => decide(true)}>
          {busy === "approve" && <Loader2 className="animate-spin" />} Approve
        </Button>
      </div>
    </Shell>
  );
}
