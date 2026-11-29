import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Activity, Bot, FileStack, Hexagon, KeyRound, LayoutDashboard, LogOut, MessagesSquare, Network, Plug, Search, Zap } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/files", label: "Files", icon: FileStack },
  { to: "/secrets", label: "Secrets", icon: KeyRound },
  { to: "/agents", label: "Agents", icon: Bot },
  { to: "/remote-servers", label: "Remote servers", icon: Network },
  { to: "/conversations", label: "Conversations", icon: MessagesSquare },
  { to: "/zapier", label: "Zapier", icon: Zap },
  { to: "/activity", label: "Activity", icon: Activity },
  { to: "/connect", label: "Connect", icon: Plug },
] as const;

export function AppShell({ email, children }: { email: string; children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/login", replace: true });
  }

  return (
    <div className="min-h-screen md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <div className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-glow">
            <Hexagon className="size-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">Agent Resource Hub</p>
            <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              <span className="pulse-dot size-1.5 rounded-full bg-primary" /> MCP online
            </p>
          </div>
        </div>
        <button
          onClick={() => setOpen(true)}
          className="mx-3 mb-3 flex items-center gap-2 rounded-md border border-sidebar-border bg-background/40 px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <Search className="size-3.5" />
          <span className="flex-1">Jump to…</span>
          <kbd className="rounded border border-sidebar-border px-1.5 font-mono text-[10px]">⌘K</kbd>
        </button>
        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map((n) => {
            const active = pathname.startsWith(n.to);
            return (
              <Link
                key={n.to}
                to={n.to}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors",
                  active
                    ? "bg-sidebar-accent text-foreground"
                    : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                )}
              >
                <n.icon className={cn("size-4", active && "text-primary")} />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-sidebar-border p-3">
          <div className="flex items-center gap-2 rounded-md px-2 py-1.5">
            <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary font-mono text-xs uppercase">
              {email.slice(0, 1)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs">{email}</p>
              <p className="font-mono text-[10px] text-muted-foreground">owner</p>
            </div>
            <button onClick={signOut} aria-label="Sign out" className="rounded p-1.5 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 pb-20 md:pb-0">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b bg-background/80 px-4 py-3 backdrop-blur md:hidden">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded bg-primary text-primary-foreground">
              <Hexagon className="size-3.5" />
            </div>
            <span className="text-sm font-semibold">Agent Hub</span>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setOpen(true)} aria-label="Search" className="rounded p-2 text-muted-foreground">
              <Search className="size-4" />
            </button>
            <button onClick={signOut} aria-label="Sign out" className="rounded p-2 text-muted-foreground">
              <LogOut className="size-4" />
            </button>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6 md:px-8 md:py-10">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t bg-sidebar/95 backdrop-blur md:hidden">
        {NAV.map((n) => {
          const active = pathname.startsWith(n.to);
          return (
            <Link key={n.to} to={n.to} className={cn("flex flex-col items-center gap-1 py-2.5 text-[10px]", active ? "text-primary" : "text-muted-foreground")}>
              <n.icon className="size-4" />
              {n.label}
            </Link>
          );
        })}
      </nav>

      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Go to…" />
        <CommandList>
          <CommandEmpty>Nothing found.</CommandEmpty>
          <CommandGroup heading="Navigate">
            {NAV.map((n) => (
              <CommandItem
                key={n.to}
                onSelect={() => {
                  setOpen(false);
                  navigate({ to: n.to });
                }}
              >
                <n.icon /> {n.label}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </div>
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
