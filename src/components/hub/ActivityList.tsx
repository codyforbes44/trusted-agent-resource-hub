import { formatDistanceToNow } from "date-fns";
import { CheckCircle2, XCircle } from "lucide-react";

export type ActivityRow = {
  id: string;
  agent_name: string | null;
  tool: string;
  resource: string | null;
  ok: boolean;
  detail: string | null;
  created_at: string;
};

export function ActivityList({ rows }: { rows: ActivityRow[] }) {
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {rows.map((r) => (
        <li key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
          {r.ok ? <CheckCircle2 className="size-4 shrink-0 text-success" /> : <XCircle className="size-4 shrink-0 text-destructive" />}
          <div className="min-w-0">
            <p className="truncate text-sm">
              <span className="font-medium">{r.agent_name ?? "Unknown agent"}</span>
              <span className="text-muted-foreground"> called </span>
              <span className="font-mono text-primary">{r.tool}</span>
              {r.resource && <span className="text-muted-foreground"> · {r.resource}</span>}
            </p>
            {r.detail && <p className="truncate font-mono text-xs text-muted-foreground">{r.detail}</p>}
          </div>
          <time className="shrink-0 font-mono text-[11px] text-muted-foreground" dateTime={r.created_at}>
            {formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}
          </time>
        </li>
      ))}
    </ul>
  );
}
