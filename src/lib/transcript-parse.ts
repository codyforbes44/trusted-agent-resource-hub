// Turns transcript text ("[time] Speaker: words" per line) into conversation entries.
export type ParsedEntry = { speaker: string; spoken_at: string | null; text: string };

const LINE = /^\s*(?:\[([^\]]{1,40})\]\s*)?([A-Za-z][\w .'-]{0,39}?)\s*[:\u2014-]\s+(.+)$/;

function toIso(stamp: string | undefined, base: Date): string | null {
  if (!stamp) return null;
  const full = Date.parse(stamp);
  if (!Number.isNaN(full)) return new Date(full).toISOString();
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(stamp.trim());
  if (!m) return null;
  let h = Number(m[1]);
  const ap = m[4]?.toLowerCase();
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  if (h > 23) return null;
  const d = new Date(base);
  d.setUTCHours(h, Number(m[2]), Number(m[3] ?? 0), 0);
  return d.toISOString();
}

/** Parse transcript text. Lines without a speaker join the previous entry; text with no speaker lines becomes one entry by `fallbackSpeaker`. */
export function parseTranscript(raw: string, fallbackSpeaker = "Ani", base = new Date()): ParsedEntry[] {
  const out: ParsedEntry[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = LINE.exec(line);
    if (m && m[2] && m[3]) {
      out.push({ speaker: m[2].trim(), spoken_at: toIso(m[1], base), text: m[3].trim() });
    } else if (out.length) {
      out[out.length - 1]!.text += `\n${line.trim()}`;
    } else {
      out.push({ speaker: fallbackSpeaker, spoken_at: null, text: line.trim() });
    }
  }
  if (out.length > 1 && out.every((e) => e.speaker === fallbackSpeaker && !e.spoken_at)) {
    return [{ speaker: fallbackSpeaker, spoken_at: null, text: out.map((e) => e.text).join("\n") }];
  }
  return out;
}
