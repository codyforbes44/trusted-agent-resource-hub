import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Hexagon, LogOut, Menu, Search, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export type NavItem = { to: string; label: string; icon: LucideIcon; exact?: boolean };

/**
 * One layout for the owner's hub and each agent's dashboard.
 * Phone: top bar + bottom bar (primary items) + "More" sheet. Tablet: icon rail. Desktop: full sidebar.
 */
export function HubShell({
  email,
  role,
  title,
  nav,
  primary,
  children,
}: {
  email: string;
  role: string;
  title: string;
  nav: readonly NavItem[];
  primary: readonly string[];
  children: ReactNode;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState(false);
  const [more, setMore] = useState(false);
  const isActive = (n: NavItem) => (n.exact ? pathname === n.to || pathname === `${n.to}/` : pathname.startsWith(n.to));
  const bottom = nav.filter((n) => primary.includes(n.to));
  const moreActive = !bottom.some(isActive);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setSearch((o) => !o);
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

  const Brand = ({ compact }: { compact?: boolean }) => (
    <div className="flex min-w-0 items-center gap-2.5">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-glow">
        <Hexagon className="size-4" />
      </div>
      {!compact && (
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{title}</p>
          <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            <span className="pulse-dot size-1.5 rounded-full bg-primary" /> {role}
          </p>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[64px_minmax(0,1fr)] lg:grid-cols-[232px_minmax(0,1fr)]">
      {/* Tablet rail + desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="flex justify-center px-3 py-5 lg:justify-start lg:px-5">
          <span className="lg:hidden"><Brand compact /></span>
          <span className="hidden min-w-0 lg:block"><Brand /></span>
        </div>
        <button
          onClick={() => setSearch(true)}
          aria-label="Jump to a page"
          className="mx-3 mb-3 flex items-center justify-center gap-2 rounded-md border border-sidebar-border bg-background/40 px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:text-foreground lg:justify-start"
        >
          <Search className="size-3.5 shrink-0" />
          <span className="hidden flex-1 lg:inline">Jump to…</span>
          <kbd className="hidden rounded border border-sidebar-border px-1.5 font-mono text-[10px] lg:inline">⌘K</kbd>
        </button>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 lg:px-3" aria-label="Main">
          {nav.map((n) => {
            const active = isActive(n);
            return (
              <Link
                key={n.to}
                to={n.to}
                title={n.label}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center justify-center gap-2.5 rounded-md px-3 py-2.5 text-sm transition-colors lg:justify-start lg:py-2",
                  active ? "bg-sidebar-accent text-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
                )}
              >
                <n.icon className={cn("size-4 shrink-0", active && "text-primary")} />
                <span className="sr-only lg:not-sr-only">{n.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-sidebar-border p-2 lg:p-3">
          <div className="flex items-center justify-center gap-2 rounded-md px-1 py-1.5 lg:justify-start lg:px-2">
            <div className="hidden size-7 shrink-0 items-center justify-center rounded-full bg-secondary font-mono text-xs uppercase lg:flex">
              {email.slice(0, 1)}
            </div>
            <div className="hidden min-w-0 flex-1 lg:block">
              <p className="truncate text-xs">{email}</p>
              <p className="font-mono text-[10px] text-muted-foreground">{role}</p>
            </div>
            <button onClick={signOut} aria-label="Sign out" className="rounded p-2 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
        {/* Phone top bar */}
        <header className="sticky top-0 z-20 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b bg-background/80 px-4 pb-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))] backdrop-blur md:hidden">
          <Brand />
          <button onClick={() => setSearch(true)} aria-label="Jump to a page" className="flex size-10 items-center justify-center rounded-md text-muted-foreground">
            <Search className="size-5" />
          </button>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 md:px-8 md:py-10">{children}</main>
      </div>

      {/* Phone bottom bar */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 grid border-t bg-sidebar/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        style={{ gridTemplateColumns: `repeat(${bottom.length + 1}, minmax(0, 1fr))` }}
      >
        {bottom.map((n) => {
          const active = isActive(n);
          return (
            <Link
              key={n.to}
              to={n.to}
              aria-current={active ? "page" : undefined}
              className={cn("flex min-h-14 flex-col items-center justify-center gap-1 text-[11px]", active ? "text-primary" : "text-muted-foreground")}
            >
              <n.icon className="size-5" />
              <span className="truncate">{n.label}</span>
            </Link>
          );
        })}
        <button
          onClick={() => setMore(true)}
          className={cn("flex min-h-14 flex-col items-center justify-center gap-1 text-[11px]", moreActive ? "text-primary" : "text-muted-foreground")}
        >
          <Menu className="size-5" />
          More
        </button>
      </nav>

      <Sheet open={more} onOpenChange={setMore}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-xl pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <SheetHeader>
            <SheetTitle>All pages</SheetTitle>
          </SheetHeader>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {nav.map((n) => {
              const active = isActive(n);
              return (
                <Link
                  key={n.to}
                  to={n.to}
                  onClick={() => setMore(false)}
                  className={cn(
                    "flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-lg border p-2 text-center text-xs",
                    active ? "border-primary text-primary" : "text-foreground",
                  )}
                >
                  <n.icon className="size-5" />
                  {n.label}
                </Link>
              );
            })}
          </div>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border p-3">
            <div className="min-w-0">
              <p className="truncate text-sm">{email}</p>
              <p className="font-mono text-[10px] text-muted-foreground">{role}</p>
            </div>
            <button onClick={signOut} className="flex min-h-10 items-center gap-1.5 rounded-md border px-3 text-sm">
              <LogOut className="size-4" /> Sign out
            </button>
          </div>
        </SheetContent>
      </Sheet>

      <CommandDialog open={search} onOpenChange={setSearch}>
        <CommandInput placeholder="Go to…" />
        <CommandList>
          <CommandEmpty>Nothing found.</CommandEmpty>
          <CommandGroup heading="Navigate">
            {nav.map((n) => (
              <CommandItem
                key={n.to}
                onSelect={() => {
                  setSearch(false);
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
