import { useEffect, useState } from "react";
import { AgentAvatar } from "@/components/hub/AgentAvatar";
import { cn } from "@/lib/utils";

type Agent = { id: string; name: string; revoked: boolean; last_seen_at: string | null; avatar_key: string | null };

/** Full-bleed video avatar: idle loop with a talking loop crossfaded on top while the agent speaks. */
export function AvatarVideo({ agent, speaking }: { agent: Agent; speaking: boolean }) {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-aspect-ratio: 1/1)");
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  if (!agent.avatar_key) {
    return (
      <div className="absolute inset-0 grid place-items-center bg-linear-to-b from-background to-muted">
        <div className={cn("transition-transform duration-300", speaking ? "scale-[2.6]" : "scale-[2.3]")}>
          <AgentAvatar agent={agent} size="lg" working={speaking} />
        </div>
      </div>
    );
  }
  const base = `/videos/${agent.avatar_key}${wide ? "-wide" : ""}`;
  const talk = `/videos/${agent.avatar_key}-talk${wide ? "-wide" : ""}`;
  return (
    <div className="absolute inset-0 overflow-hidden bg-black" aria-hidden>
      <video key={base} className="absolute inset-0 size-full object-cover" src={`${base}.mp4`} poster={`${base}.jpg`} autoPlay muted loop playsInline preload="auto" />
      <video
        key={talk}
        className={cn("absolute inset-0 size-full object-cover transition-opacity duration-300 ease-out motion-reduce:transition-none", speaking ? "opacity-100" : "opacity-0")}
        src={`${talk}.mp4`}
        poster={`${base}.jpg`}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
      />
    </div>
  );
}
