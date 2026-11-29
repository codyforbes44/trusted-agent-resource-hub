import { avatarStatus } from "@/lib/console-rules";
import { cn } from "@/lib/utils";

function hue(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return h;
}

const RING: Record<string, string> = { active: "ring-primary", idle: "ring-border", revoked: "ring-destructive" };

/** Deterministic colour avatar with a status ring; pulses while the agent is working. */
export function AgentAvatar({
  agent,
  size = "md",
  working = false,
}: {
  agent: { id: string; name: string; revoked: boolean; last_seen_at: string | null };
  size?: "sm" | "md" | "lg";
  working?: boolean;
}) {
  const status = avatarStatus(agent);
  const h = hue(agent.id);
  const initials = agent.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "A";
  const dim = size === "lg" ? "size-16 text-xl" : size === "sm" ? "size-8 text-xs" : "size-10 text-sm";
  return (
    <span className="relative inline-flex shrink-0" aria-label={`${agent.name}, ${status}`} role="img">
      {working && <span className="absolute inset-0 rounded-full bg-primary/40 motion-safe:animate-ping" aria-hidden />}
      <span
        className={cn("relative inline-flex items-center justify-center rounded-full font-semibold text-white ring-2 ring-offset-2 ring-offset-background transition-transform motion-safe:hover:scale-105", dim, RING[status], status === "revoked" && "opacity-60 grayscale")}
        style={{ background: `linear-gradient(135deg, hsl(${h} 70% 45%), hsl(${(h + 50) % 360} 70% 35%))` }}
        aria-hidden
      >
        {initials}
      </span>
      {status === "active" && <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-background bg-primary motion-safe:animate-pulse" aria-hidden />}
    </span>
  );
}
