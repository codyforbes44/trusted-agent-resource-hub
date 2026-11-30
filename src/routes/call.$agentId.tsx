import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { Phone, ShieldOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AgentAvatar } from "@/components/hub/AgentAvatar";
import { Button } from "@/components/ui/button";
import { useAgentCall } from "@/components/console/useAgentCall";
import { voiceCallRefusal, type VoiceCaller } from "@/lib/voice-rules";

const COLS = "id, name, revoked, last_seen_at, avatar_key, user_id";

export const Route = createFileRoute("/call/$agentId")({
  ssr: false,
  beforeLoad: async ({ location, params }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/login", search: { next: location.href } });
    const { data: isOwner } = await supabase.rpc("is_owner");
    const caller: VoiceCaller = isOwner ? { kind: "owner" } : { kind: "agent", userId: data.user.id };
    const { data: agent } = isOwner
      ? await supabase.from("agents").select(COLS).eq("id", params.agentId).maybeSingle()
      : await supabase.from("agents").select(COLS).eq("user_id", data.user.id).eq("id", params.agentId).maybeSingle();
    return { agent, isOwner: !!isOwner, refusal: voiceCallRefusal(caller, agent) };
  },
  head: () => ({ meta: [{ title: "Voice call" }, { name: "robots", content: "noindex" }] }),
  component: CallPage,
});

function CallPage() {
  const { agent, isOwner, refusal } = Route.useRouteContext();
  const call = useAgentCall(refusal ? null : agent);
  const back = isOwner ? (agent ? { to: "/agents/$agentId/console" as const, params: { agentId: agent.id } } : { to: "/agents" as const }) : { to: "/me" as const };
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm text-center">
        {refusal || !agent ? (
          <>
            <ShieldOff className="mx-auto mb-4 size-8 text-warning" />
            <h1 className="text-lg font-semibold">{refusal ?? "You can't call this agent."}</h1>
            <p className="mt-2 text-sm text-muted-foreground">Call links work only for the hub owner or the agent's own account.</p>
          </>
        ) : (
          <>
            <div className="flex justify-center"><AgentAvatar agent={agent} size="lg" working={call.busy} /></div>
            <h1 className="mt-4 text-xl font-semibold">Call {agent.name}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {agent.name} can use only its own granted tools, files and secret names. The call is logged in Activity and billed by the second.
            </p>
            <Button onClick={call.start} disabled={call.busy} size="lg" className="mt-6 min-h-12 w-full">
              <Phone className="size-4" /> Start call
            </Button>
          </>
        )}
        <Link {...back} className="mt-4 inline-block text-sm text-muted-foreground hover:text-foreground">Back</Link>
      </div>
      {call.overlay}
    </main>
  );
}
