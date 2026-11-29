import { format, formatDistanceToNow } from "date-fns";

/** Relative time plus absolute local date and time, e.g. "5 minutes ago · 2026-11-29 21:24". */
export function formatWhen(iso: string): string {
  const d = new Date(iso);
  return `${formatDistanceToNow(d, { addSuffix: true })} · ${format(d, "yyyy-MM-dd HH:mm")}`;
}
