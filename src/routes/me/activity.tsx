import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Activity } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/hub/AppShell";
import { ListSkeleton, LoadMore, Section } from "@/components/hub/blocks";
import { Timestamp } from "@/components/hub/Timestamp";
import { myActivityQuery } from "@/lib/agent-queries";
import { cn } from "@/lib/utils";

type Show = "all" | "failed";
export const Route = createFileRoute("/me/activity")({
  validateSearch: (s: Record<string, unknown>): { show?: Show } => (s["show"] === "failed" ? { show: "failed" } : {}),
  head: () => ({ meta: [{ title: "Activity · My agent dashboard" }] }),
  component: MyActivity,
});

const PAGE = 40;

function MyActivity() {
  const { show = "all" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const a = useQuery(myActivityQuery);
  const [limit, setLimit] = useState(PAGE);
  const rows = (a.data ?? []).filter((r) => show === "all" || !r.ok);

  return (
    <>
      <PageHeader eyebrow="Agent" title="Activity" description="Your own calls, dashboard actions and failed sign-ins." />
      <div className="mb-3 inline-flex rounded-md border p-0.5" role="group" aria-label="Filter">
        {(["all", "failed"] as const).map((v) => (
          <button
            key={v}
            aria-pressed={show === v}
            onClick={() => navigate({ search: v === "all" ? {} : { show: v }, replace: true })}
            className={cn("min-h-9 rounded px-3 text-sm", show === v ? "bg-secondary text-foreground" : "text-muted-foreground")}
          >
            {v === "all" ? "Everything" : "Failed only"}
          </button>
        ))}
      </div>
      {a.isLoading ? <ListSkeleton /> : rows.length === 0 ? (
        <EmptyState icon={Activity} title="Nothing logged yet" body={show === "failed" ? "No failed calls or sign-ins." : "Your calls will show here."} />
      ) : (
        <Section>
          <ul className="divide-y divide-border">
            {rows.slice(0, limit).map((r) => (
              <li key={r.id} className="py-2.5 text-sm">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                  <p className={cn("min-w-0 truncate font-medium", !r.ok && "text-destructive")}>{r.label}</p>
                  <Timestamp iso={r.at} className="shrink-0 text-xs text-muted-foreground" />
                </div>
                {(r.resource || r.detail) && (
                  <p className="truncate text-xs text-muted-foreground">{[r.resource, r.detail].filter(Boolean).join(" · ")}</p>
                )}
              </li>
            ))}
          </ul>
          <LoadMore shown={Math.min(limit, rows.length)} total={rows.length} onMore={() => setLimit((l) => l + PAGE)} />
        </Section>
      )}
    </>
  );
}
