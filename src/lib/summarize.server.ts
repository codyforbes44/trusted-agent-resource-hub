// Extracts key points from a remote tool result with the Lovable AI Gateway.
import { generateResponse } from "@lovable.dev/ai-gateway";

export type ResultSummary = { title: string; summary: string; key_points: string[]; keywords: string[] };

const MAX_INPUT_CHARS = 150_000;

export async function summarizeResult(source: string, text: string, focus?: string): Promise<ResultSummary> {
  const res = await generateResponse({
    model: "openai/gpt-6.1-terra",
    instructions:
      "You turn raw tool output into a concise, searchable summary. Extract only facts present in the input. Keywords are short search terms (names, ids, topics).",
    input: [
      {
        role: "user",
        content: `Source: ${source}\n${focus ? `Focus on: ${focus}\n` : ""}\nTool output:\n${text.slice(0, MAX_INPUT_CHARS)}`,
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "result_summary",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["title", "summary", "key_points", "keywords"],
          properties: {
            title: { type: "string" },
            summary: { type: "string" },
            key_points: { type: "array", items: { type: "string" } },
            keywords: { type: "array", items: { type: "string" } },
          },
        },
      },
    },
  });
  let out = "";
  for (const item of res.output ?? []) {
    if (item.type === "message") for (const c of item.content) if (c.type === "output_text") out += c.text;
  }
  return JSON.parse(out) as ResultSummary;
}

export function summaryMarkdown(source: string, s: ResultSummary) {
  return [
    `# ${s.title}`,
    "",
    `Source: ${source}  `,
    `Created: ${new Date().toISOString()}  `,
    `Keywords: ${s.keywords.join(", ")}`,
    "",
    "## Summary",
    s.summary,
    "",
    "## Key points",
    ...s.key_points.map((p) => `- ${p}`),
    "",
  ].join("\n");
}
