import { Timestamp } from "./Timestamp";
import { CheckCircle2, XCircle } from "lucide-react";

export type ActivityRow = {
  id: string;
  agent_name: string | null;
  tool: string;
  resource: string | null;
  ok: boolean;
  detail: string | null;
  created_at: string;
  kind?: "call" | "auth_failure";
};

export function ActivityList({ rows }: { rows: ActivityRow[] }) {
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {rows.map((r) => (
        <li key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
          {r.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success sm:mt-0" aria-label="Succeeded" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-destructive sm:mt-0" aria-label="Failed" />}
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm sm:truncate">
              <span className="font-medium">{r.agent_name ?? "Unknown agent"}</span>
              <span className="text-muted-foreground">{r.kind === "auth_failure" ? " sign-in rejected: " : " called "}</span>
              <span className="font-mono text-primary">{r.tool}</span>
              {r.resource && <span className="text-muted-foreground"> · {r.resource}</span>}
            </p>
            {r.detail && <p className="truncate font-mono text-xs text-muted-foreground">{r.detail}</p>}
          </div>
          <Timestamp iso={r.created_at} className="col-start-2 font-mono text-[11px] text-muted-foreground sm:col-start-auto sm:shrink-0 sm:text-right" />
        </li>
      ))}
    </ul>
  );
}
