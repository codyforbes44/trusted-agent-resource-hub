import { formatWhen } from "@/lib/when";

/** Shows relative time plus absolute local date and time. */
export function Timestamp({ iso, prefix, className }: { iso: string; prefix?: string; className?: string }) {
  return (
    <time dateTime={iso} title={new Date(iso).toString()} className={className} suppressHydrationWarning>
      {prefix ? `${prefix} ` : ""}
      {formatWhen(iso)}
    </time>
  );
}
