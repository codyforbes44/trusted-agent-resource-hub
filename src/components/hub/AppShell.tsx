import type { ReactNode } from "react";
import { Activity, Bot, FileStack, Inbox, KeyRound, KeySquare, LayoutDashboard, Gamepad2, MessagesSquare, Network, Plug, Zap } from "lucide-react";
import { HubShell } from "./HubShell";

const NAV = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/files", label: "Files", icon: FileStack },
  { to: "/secrets", label: "Secrets", icon: KeyRound },
  { to: "/agents", label: "Agents", icon: Bot },
  { to: "/remote-servers", label: "Remote servers", icon: Network },
  { to: "/instructions", label: "Instructions", icon: Inbox },
  { to: "/conversations", label: "Conversations", icon: MessagesSquare },
  { to: "/zapier", label: "Zapier", icon: Zap },
  { to: "/game", label: "Island game", icon: Gamepad2 },
  { to: "/activity", label: "Activity", icon: Activity },
  { to: "/api-keys", label: "API keys", icon: KeySquare },
  { to: "/connect", label: "Connect", icon: Plug },
] as const;
const PRIMARY = ["/dashboard", "/files", "/agents", "/activity"] as const;

export function AppShell({ email, children }: { email: string; children: ReactNode }) {
  return (
    <HubShell email={email} role="owner" title="Agent Resource Hub" nav={NAV} primary={PRIMARY}>
      {children}
    </HubShell>
  );
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-8 grid grid-cols-1 gap-4 sm:flex sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-primary">{eyebrow}</p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, body, action }: { icon: typeof Bot; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-16 text-center">
      <div className="mb-4 flex size-11 items-center justify-center rounded-md border bg-card">
        <Icon className="size-5 text-muted-foreground" />
      </div>
      <h3 className="font-medium">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
