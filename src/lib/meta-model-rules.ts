// Pure rules for the Meta model tool (dependency-free for tests).
export const META_MODEL = "muse-wonder-1.0";
export const DEFAULT_META_MODEL_DAILY_CAP = 50;
export const META_MODEL_ACTIVITY_TOOLS = ["ask_meta_model", "dashboard: ask_meta_model", "console: ask_meta_model"] as const;

export function newAgentMetaModelDefaults() {
  return { allow_meta_model: false, meta_model_daily_cap: DEFAULT_META_MODEL_DAILY_CAP };
}

export function utcDayStart(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

export function metaDailyCapRefusal(used: number, cap: number) {
  return used >= cap
    ? `Daily Meta model cap reached (${cap} calls per UTC day). Ask the owner to raise the cap or try again tomorrow.`
    : null;
}

export function parseMetaDailyCap(value: string) {
  const cap = Number(value);
  return Number.isInteger(cap) && cap >= 0 ? cap : null;
}

export function metaRefusal(agent: { allow_meta_model: boolean }) {
  return agent.allow_meta_model ? null : "Using the Meta model is not allowed for this agent.";
}

type Part = { type?: string; text?: string };
type Out = { type?: string; content?: Part[] };
/** Pull reply text from a Responses-style body. */
export function metaText(body: { output_text?: string; output?: Out[] }) {
  if (typeof body.output_text === "string" && body.output_text) return body.output_text;
  return (body.output ?? [])
    .filter((o) => o.type === "message")
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("\n");
}
