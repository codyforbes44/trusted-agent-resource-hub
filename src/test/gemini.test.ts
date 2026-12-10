import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { microphonePCM } from "@/lib/voice-pcm";
import { geminiVoiceTools, parseGeminiAudio } from "@/lib/gemini-voice";
import { authenticateCronRequest } from "@/lib/cron-auth.server";

const sdk = vi.hoisted(() => ({ construct: vi.fn(), stream: vi.fn(), connect: vi.fn() }));
vi.mock("@google/genai/web", () => ({
  Modality: { AUDIO: "AUDIO" },
  GoogleGenAI: class {
    constructor(options: unknown) { sdk.construct(options); }
    models = { generateContentStream: sdk.stream };
    live = { connect: sdk.connect };
  },
}));
const { summarizeResult } = await import("@/lib/summarize.server");
const { bindLiveConnection, getLiveConfig } = await import("@/lib/live-relay.server");

afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); vi.clearAllMocks(); });

describe("Gemini summaries", () => {
  beforeEach(() => { vi.stubEnv("GEMINI_API_KEY", "synthetic-test-credential"); });
  it("initializes the Google SDK and drains a structured stream", async () => {
    const expected = { title: "Result", summary: "Only facts", key_points: ["Done"], keywords: ["result"] };
    sdk.stream.mockImplementation(async function* () {
      const text = JSON.stringify(expected);
      yield { text: text.slice(0, 20) };
      yield { text: text.slice(20) };
    });
    expect(await summarizeResult("remote", "Done", "status")).toEqual(expected);
    expect(sdk.construct).toHaveBeenCalledWith(expect.objectContaining({ apiKey: "synthetic-test-credential" }));
    expect(sdk.stream).toHaveBeenCalledWith(expect.objectContaining({
      model: "gemini-3.8-flash", contents: expect.stringContaining("Focus on: status"),
      config: expect.objectContaining({ responseMimeType: "application/json" }),
    }));
  });
  it("rejects malformed provider output rather than saving a broken summary", async () => {
    sdk.stream.mockImplementation(async function* () { yield { text: '{"title":"Missing fields"}' }; });
    await expect(summarizeResult("remote", "facts")).rejects.toThrow();
  });
  it("does not fall back to the Lovable key when Gemini is missing", () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("LOVABLE_API_KEY", "unused-test-credential");
    expect(() => getLiveConfig()).toThrow("GEMINI_API_KEY is not set");
  });
});

describe("Gemini cron authentication", () => {
  const request = (token?: string) => new Request("https://example.test/cron", { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  it("accepts only the Gemini secret and rejects the old secret", async () => {
    vi.stubEnv("GEMINI_CRON_SECRET", "synthetic-gemini-cron");
    vi.stubEnv("LOVABLE_CRON_SECRET", "synthetic-old-cron");
    expect(await authenticateCronRequest(request("synthetic-gemini-cron"))).toBeNull();
    expect((await authenticateCronRequest(request("synthetic-old-cron")))?.status).toBe(401);
    expect((await authenticateCronRequest(request()))?.status).toBe(401);
  });
  it("fails closed when Gemini cron authentication is not configured", async () => {
    vi.stubEnv("GEMINI_CRON_SECRET", "");
    expect((await authenticateCronRequest(request("anything")))?.status).toBe(500);
  });
});

describe("Gemini voice audio and permissions", () => {
  it("accepts only bounded 16 kHz PCM input", () => {
    expect(parseGeminiAudio({ data: "AAA=", mimeType: "audio/pcm;rate=16000" }).data).toBe("AAA=");
    expect(() => parseGeminiAudio({ data: "AAA=", mimeType: "audio/pcm;rate=24000" })).toThrow();
    expect(() => parseGeminiAudio({ data: "AA==", mimeType: "audio/pcm;rate=16000" })).toThrow();
    expect(() => parseGeminiAudio({ data: "A".repeat(32772), mimeType: "audio/pcm;rate=16000" })).toThrow();
  });
  it("encodes signed little-endian samples and downsamples microphone audio", () => {
    const bytes = microphonePCM(new Float32Array([-1, 0, 1]), 16000);
    const view = new DataView(bytes.buffer as ArrayBuffer);
    expect([0, 2, 4].map((offset) => view.getInt16(offset, true))).toEqual([-32768, 0, 32767]);
    expect(microphonePCM(new Float32Array([1, 1, 1, -1, -1, -1]), 48000)).toEqual(new Uint8Array([255, 127, 0, 128]));
  });
  it("keeps secret values and arbitrary tool execution outside the voice declarations", () => {
    expect(geminiVoiceTools.map((tool) => tool.name)).toEqual([
      "list_my_tools", "list_my_files", "read_my_file", "list_my_secrets", "ask_meta_model", "call_remote_tool",
    ]);
  });
  it("rejects unauthenticated callers before opening a paid Google session", async () => {
    vi.useFakeTimers();
    let receive: (data: unknown) => void = () => {};
    const send = vi.fn(), close = vi.fn();
    const tasks: Promise<unknown>[] = [];
    bindLiveConnection({ readyState: 1, send, close, onMessage: (handler) => { receive = handler; }, onClose: () => {}, onError: () => {} },
      { key: "synthetic-test-credential", liveModel: "gemini-4-live" }, { waitUntil: (task) => { tasks.push(task); } });
    receive(JSON.stringify({ type: "app.start", token: "invalid", agentId: "unknown" }));
    await Promise.all(tasks);
    expect(sdk.connect).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
    expect(send.mock.calls.map(([message]) => JSON.parse(message).type)).toContain("app.error");
    expect(vi.getTimerCount()).toBe(0);
  });
});