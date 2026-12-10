// Extracts key points from a remote tool result with the owner's Gemini credential.
import { z } from "zod";
import { geminiClient, GEMINI_TEXT_MODEL } from "./gemini.server";

export type ResultSummary = { title: string; summary: string; key_points: string[]; keywords: string[] };

const MAX_INPUT_CHARS = 150_000;

export async function summarizeResult(source: string, text: string, focus?: string): Promise<ResultSummary> {
  const stream = await geminiClient().models.generateContentStream({
    model: GEMINI_TEXT_MODEL,
    contents: `Source: ${source}\n${focus ? `Focus on: ${focus}\n` : ""}\nTool output:\n${text.slice(0, MAX_INPUT_CHARS)}`,
    config: {
    systemInstruction:
      "You turn raw tool output into a concise, searchable summary. Extract only facts present in the input. Keywords are short search terms (names, ids, topics).",
    responseMimeType: "application/json",
    responseJsonSchema: {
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
  });
  let out = "";
  for await (const chunk of stream) {
    out += chunk.text ?? "";
  }
  return z.object({
    title: z.string(), summary: z.string(), key_points: z.array(z.string()), keywords: z.array(z.string()),
  }).parse(JSON.parse(out));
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
