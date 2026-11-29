// Pure rules for live voice calls (dependency-free for tests).
import { wrapUntrustedExternalContent } from "./remote-content";

/** Why a voice call may not start for this agent, or null when it may. Owner-only, never for revoked agents. */
export function voiceCallRefusal(isOwner: boolean, agent: { revoked: boolean } | null): string | null {
  if (!isOwner) return "Only the owner can call an agent.";
  if (!agent) return "This agent no longer exists.";
  if (agent.revoked) return "This agent is revoked, so you can't call it.";
  return null;
}

export type VoiceToolCall =
  | { tool: "list_my_tools" }
  | { tool: "ask_meta_model"; prompt: string }
  | { tool: "call_remote_tool"; server: string; name: string; args: Record<string, unknown> };

/** Validate a backend model's tool call. Throws on anything outside the three voice tools. */
export function parseVoiceToolCall(name: string, rawArguments: string): VoiceToolCall {
  const value: unknown = JSON.parse(rawArguments || "{}");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid tool arguments");
  const v = value as Record<string, unknown>;
  if (name === "list_my_tools") return { tool: "list_my_tools" };
  if (name === "ask_meta_model") {
    const prompt = v["prompt"];
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 20_000) throw new Error("Invalid prompt");
    return { tool: "ask_meta_model", prompt };
  }
  if (name === "call_remote_tool") {
    const server = v["server"];
    const tool = v["tool"];
    const json = v["arguments_json"];
    if (typeof server !== "string" || !server || server.length > 80) throw new Error("Invalid server");
    if (typeof tool !== "string" || !tool || tool.length > 128) throw new Error("Invalid tool");
    if (typeof json !== "string" || json.length > 20_000) throw new Error("Invalid tool arguments");
    const args: unknown = json.trim() ? JSON.parse(json) : {};
    if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Tool arguments must be a JSON object");
    return { tool: "call_remote_tool", server, name: tool, args: args as Record<string, unknown> };
  }
  throw new Error("Unsupported backend tool");
}

/** Text handed back to the backend model: remote output is always labelled untrusted. */
export function voiceToolOutput(result: { ok: boolean; text: string; external?: string }) {
  const text = result.text.slice(0, 8000);
  const body = result.external ? wrapUntrustedExternalContent(result.external, text) : text;
  return JSON.stringify({ ok: result.ok, result: body });
}

/** Whole seconds between two timestamps, never negative. */
export function callDurationSeconds(startedAt: number, endedAt: number) {
  return Math.max(0, Math.round((endedAt - startedAt) / 1000));
}
