import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";
import { saveResult } from "../file-forward";
import { saveRefusal } from "../file-forward-rules";

export default defineTool({
  name: "summarize_result",
  title: "Summarize result into a file",
  description:
    "Give the hub a remote tool result; an AI model extracts the key points and keywords and saves them as a searchable Markdown summary file. Requires read-and-write file access.",
  inputSchema: {
    source: z.string().min(1).max(200).describe("Where the result came from, e.g. server/tool."),
    result: z.string().min(1).max(500_000).describe("The raw result text to summarize."),
    focus: z.string().max(500).optional().describe("Optional: what to focus on."),
    folder: z.string().max(200).optional().describe("Folder for the summary; defaults to Summaries."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ source, result, focus, folder }, ctx) => {
    const s = await resolveAgent(ctx);
    const refusal = saveRefusal(s.agent.file_access);
    if (refusal) {
      await log(s, "summarize_result", source, false, refusal);
      throw new ToolError(refusal);
    }
    const { summarizeResult, summaryMarkdown } = await import("../../summarize.server");
    let summary;
    try {
      summary = await summarizeResult(source, result, focus);
    } catch (e) {
      console.error("summarize failed", e);
      await log(s, "summarize_result", source, false, "AI summary failed");
      throw new ToolError("The AI summary could not be created. Try again later.");
    }
    const slug = summary.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "summary";
    const name = `${slug}-${new Date().toISOString().slice(0, 10)}.md`;
    const id = await saveResult(s, source, name, summaryMarkdown(source, summary), folder ?? "Summaries");
    await log(s, "summarize_result", `${source} → ${name}`, true, `${summary.key_points.length} key points`);
    return {
      content: [{ type: "text", text: `Saved ${name} (id ${id}).\n\n${summary.summary}\n\n${summary.key_points.map((p) => `- ${p}`).join("\n")}` }],
      structuredContent: { file_id: id, name, title: summary.title, keywords: summary.keywords, key_points: summary.key_points },
    };
  },
});
