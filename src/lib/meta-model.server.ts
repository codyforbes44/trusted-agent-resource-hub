import { META_MODEL, metaText } from "./meta-model-rules";

export async function askMetaModel(prompt: string, instructions?: string) {
  const key = process.env["MODEL_API_KEY"];
  if (!key) throw new Error("MODEL_API_KEY is not set");
  const res = await fetch("https://api.meta.ai/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: META_MODEL,
      ...(instructions ? { instructions } : {}),
      input: [{ role: "user", content: [{ type: "input_text", text: prompt }] }],
      stream: false,
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Meta returned HTTP ${res.status}`);
  const text = metaText(await res.json());
  if (!text) throw new Error("Meta returned no text");
  return text;
}
