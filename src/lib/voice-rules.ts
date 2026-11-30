// Pure rules for live voice calls (dependency-free for tests).
import { wrapUntrustedExternalContent } from "./remote-content";

import { isProtectedSecret } from "./secret-rules";

export type VoiceCaller = { kind: "owner" } | { kind: "agent"; userId: string };

/**
 * Why a voice call may not start, or null when it may. The owner may call any active agent;
 * an agent account may call only the agent linked to it. Never revoked agents.
 */
export function voiceCallRefusal(caller: VoiceCaller | null, agent: { revoked: boolean; user_id?: string | null } | null): string | null {
  if (!caller) return "You can't call this agent.";
  if (caller.kind === "agent" && (!agent || agent.user_id !== caller.userId)) return "You can't call this agent.";
  if (!agent) return "This agent no longer exists.";
  if (agent.revoked) return caller.kind === "owner" ? "This agent is revoked, so you can't call it." : "Your access was revoked, so you can't start a call.";
  return null;
}

/** Activity prefix for a call's actions: owner calls log as console, agent calls as dashboard. */
export function voiceLogPrefix(caller: VoiceCaller): "console" | "dashboard" {
  return caller.kind === "owner" ? "console" : "dashboard";
}

const TEXT_MIME = /^text\/|json|xml|javascript|yaml|csv|markdown|sql/;
export const VOICE_FILE_CHARS = 8000;

/** Why a voice call may not read this file, or null. Needs file access and an agent-visible text file. */
export function voiceFileRefusal(fileAccess: string, file: { agent_visible: boolean; mime_type: string; size_bytes: number } | null, directoryScoped = false): string | null {
  if (fileAccess !== "read" && fileAccess !== "write") return "This agent has no file access.";
  if (!file || (!directoryScoped && !file.agent_visible)) return "File not found.";
  if (!TEXT_MIME.test(file.mime_type)) return "Only text files can be read aloud.";
  if (file.size_bytes > 2 * 1024 * 1024) return "This file is too large to read in a call.";
  return null;
}

/** Granted secret names safe to mention in a call: protected names removed, never values. */
export function voiceSecretNames(names: string[]): string[] {
  return names.filter((n) => !isProtectedSecret(n)).sort();
}

export type VoiceToolCall =
  | { tool: "list_my_tools" }
  | { tool: "list_my_files" }
  | { tool: "read_my_file"; file: string }
  | { tool: "list_my_secrets" }
  | { tool: "ask_meta_model"; prompt: string }
  | { tool: "call_remote_tool"; server: string; name: string; args: Record<string, unknown> };

/** Validate a backend model's tool call. Throws on anything outside the voice tools. */
export function parseVoiceToolCall(name: string, rawArguments: string): VoiceToolCall {
  const value: unknown = JSON.parse(rawArguments || "{}");
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid tool arguments");
  const v = value as Record<string, unknown>;
  if (name === "list_my_tools") return { tool: "list_my_tools" };
  if (name === "list_my_files") return { tool: "list_my_files" };
  if (name === "list_my_secrets") return { tool: "list_my_secrets" };
  if (name === "read_my_file") {
    const file = v["file"];
    if (typeof file !== "string" || !file.trim() || file.length > 255) throw new Error("Invalid file");
    return { tool: "read_my_file", file: file.trim() };
  }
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
