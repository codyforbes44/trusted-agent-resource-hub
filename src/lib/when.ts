import { format, formatDistanceToNow } from "date-fns";

/** Relative time plus absolute local date and time, e.g. "5 minutes ago · 2026-11-29 21:24". */
export function formatWhen(iso: string): string {
  const d = new Date(iso);
  return `${formatDistanceToNow(d, { addSuffix: true })} · ${format(d, "yyyy-MM-dd HH:mm")}`;
}

/** Absolute local date and time first, relative second, e.g. "2026-12-10 19:24 · 5 minutes ago". */
export function formatAbsoluteWhen(iso: string): string {
  const d = new Date(iso);
  return `${format(d, "yyyy-MM-dd HH:mm")} · ${formatDistanceToNow(d, { addSuffix: true })}`;
}
