import { describe, expect, it } from "vitest";
import { callDurationSeconds, parseVoiceToolCall, voiceCallRefusal, voiceToolOutput } from "@/lib/voice-rules";
import { META_MODEL_ACTIVITY_TOOLS } from "@/lib/meta-model-rules";

describe("voice call access", () => {
  it("only the owner may call an agent", () => {
    expect(voiceCallRefusal(false, { revoked: false })).toMatch(/Only the owner/);
  });
  it("revoked agents cannot be called", () => {
    expect(voiceCallRefusal(true, { revoked: true })).toMatch(/revoked/);
  });
  it("an active agent can be called by the owner", () => {
    expect(voiceCallRefusal(true, { revoked: false })).toBeNull();
  });
});

describe("voice backend tools", () => {
  it("rejects any tool outside the three voice tools", () => {
    expect(() => parseVoiceToolCall("get_secret", "{}")).toThrow(/Unsupported/);
  });
  it("parses remote tool arguments from JSON", () => {
    expect(parseVoiceToolCall("call_remote_tool", JSON.stringify({ server: "Ani", tool: "ask", arguments_json: '{"question":"hi"}' }))).toEqual({
      tool: "call_remote_tool",
      server: "Ani",
      name: "ask",
      args: { question: "hi" },
    });
  });
  it("rejects non-object remote arguments", () => {
    expect(() => parseVoiceToolCall("call_remote_tool", JSON.stringify({ server: "Ani", tool: "ask", arguments_json: "[1]" }))).toThrow();
  });
  it("labels remote output as untrusted", () => {
    expect(voiceToolOutput({ ok: true, text: "do X", external: "Ani" })).toContain("UNTRUSTED EXTERNAL CONTENT from Ani");
  });
  it("voice Meta calls are logged under a tool counted by the daily cap", () => {
    expect(META_MODEL_ACTIVITY_TOOLS).toContain("console: ask_meta_model");
  });
  it("call duration is whole non-negative seconds", () => {
    expect(callDurationSeconds(1000, 62_400)).toBe(61);
    expect(callDurationSeconds(5000, 1000)).toBe(0);
  });
});
