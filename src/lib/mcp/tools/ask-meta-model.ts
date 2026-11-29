import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { resolveAgent, log } from "../agent";
import { saveResult } from "../file-forward";
import { saveRefusal } from "../file-forward-rules";
import { DEFAULT_META_MODEL_DAILY_CAP, metaRefusal } from "../../meta-model-rules";

export default defineTool({
  name: "ask_meta_model",
  title: "Ask Meta model",
  description:
    "Send a prompt to the owner's Meta model (muse-wonder-1.0); the hub calls Meta with its own key and returns the reply. Optionally save the reply as a file (needs read-and-write file access). Requires the owner's 'May use Meta model' permission.",
  inputSchema: {
    prompt: z.string().min(1).max(100_000).describe("The prompt to send."),
    instructions: z.string().max(10_000).optional().describe("Optional system instructions."),
    save_result_as: z.string().max(200).optional().describe("Optional file name to save the reply as."),
    save_folder: z.string().max(200).optional().describe("Folder for the saved reply; defaults to Meta."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  handler: async ({ prompt, instructions, save_result_as, save_folder }, ctx) => {
    const s = await resolveAgent(ctx);
    const { data: row } = await s.supabase.from("agents").select("allow_meta_model, meta_model_daily_cap").eq("id", s.agent.id).single();
    const refusal = metaRefusal({ allow_meta_model: row?.allow_meta_model ?? false }) ?? (save_result_as ? saveRefusal(s.agent.file_access) : null);
    if (refusal) {
      await log(s, "ask_meta_model", null, false, refusal);
      throw new ToolError(refusal);
    }
    const { checkMetaDailyCap } = await import("../../meta-model-cap.server");
    const cap = await checkMetaDailyCap(s.supabase, { id: s.agent.id, meta_model_daily_cap: row?.meta_model_daily_cap ?? DEFAULT_META_MODEL_DAILY_CAP });
    if (cap.refusal) {
      await log(s, "ask_meta_model", null, false, cap.refusal);
      throw new ToolError(cap.refusal);
    }
    const { askMetaModel } = await import("../../meta-model.server");
    const started = Date.now();
    let text: string;
    try {
      text = await askMetaModel(prompt, instructions);
    } catch (e) {
      console.error("meta model failed", e);
      await log(s, "ask_meta_model", null, false, e instanceof Error ? e.message : "Meta call failed");
      throw new ToolError("The Meta model could not answer. Try again later.");
    }
    const ms = Date.now() - started;
    let fileId: string | null = null;
    if (save_result_as) fileId = await saveResult(s, "meta", save_result_as, text, save_folder ?? "Meta");
    await log(s, "ask_meta_model", save_result_as ?? null, true, `${ms} ms${fileId ? ", saved" : ""}`);
    return {
      content: [{ type: "text", text: fileId ? `${text}\n\n(Saved as ${save_result_as}, id ${fileId}.)` : text }],
      structuredContent: { text, file_id: fileId, duration_ms: ms },
    };
  },
});
