// Pure rules for the Meta model tool (dependency-free for tests).
export const META_MODEL = "muse-wonder-1.0";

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
