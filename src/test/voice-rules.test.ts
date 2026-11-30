import { describe, expect, it } from "vitest";
import { callDurationSeconds, parseVoiceToolCall, voiceCallRefusal, voiceFileRefusal, voiceLogPrefix, voiceSecretNames, voiceToolOutput } from "@/lib/voice-rules";
import { META_MODEL_ACTIVITY_TOOLS } from "@/lib/meta-model-rules";

describe("voice call access", () => {
  const owner = { kind: "owner" } as const;
  const wren = { kind: "agent", userId: "u-wren" } as const;
  it("a signed-out or unknown caller cannot call", () => {
    expect(voiceCallRefusal(null, { revoked: false })).toMatch(/can't call this agent/);
  });
  it("revoked agents cannot be called", () => {
    expect(voiceCallRefusal(owner, { revoked: true })).toMatch(/revoked/);
    expect(voiceCallRefusal(wren, { revoked: true, user_id: "u-wren" })).toMatch(/revoked/);
  });
  it("the owner can call any active agent", () => {
    expect(voiceCallRefusal(owner, { revoked: false, user_id: "u-wren" })).toBeNull();
  });
  it("an agent account can call only its own agent", () => {
    expect(voiceCallRefusal(wren, { revoked: false, user_id: "u-wren" })).toBeNull();
    expect(voiceCallRefusal(wren, { revoked: false, user_id: "u-june" })).toMatch(/can't call this agent/);
    expect(voiceCallRefusal(wren, null)).toMatch(/can't call this agent/);
  });
  it("agent calls log on the dashboard, owner calls in the console", () => {
    expect(voiceLogPrefix(owner)).toBe("console");
    expect(voiceLogPrefix(wren)).toBe("dashboard");
  });
});

describe("voice files and secrets", () => {
  const md = { agent_visible: true, mime_type: "text/markdown", size_bytes: 100 };
  it("needs file access", () => {
    expect(voiceFileRefusal("none", md)).toMatch(/no file access/);
    expect(voiceFileRefusal("read", md)).toBeNull();
  });
  it("hidden files are not found", () => {
    expect(voiceFileRefusal("write", { ...md, agent_visible: false })).toMatch(/not found/);
  });
  it("only text files are read", () => {
    expect(voiceFileRefusal("read", { ...md, mime_type: "image/png" })).toMatch(/text files/);
  });
  it("protected secrets are never listed", () => {
    expect(voiceSecretNames(["MODEL_API_KEY", "HUB_MCP_URL"])).toEqual(["HUB_MCP_URL"]);
  });
  it("there is no voice tool that returns a secret value", () => {
    expect(() => parseVoiceToolCall("get_secret", JSON.stringify({ name: "HUB_MCP_URL" }))).toThrow(/Unsupported/);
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
