import { describe, expect, it } from "vitest";
import {
  externalInstructionDefaults,
  fileSourceLabel,
  instructionSourceLabel,
  isAgentVisibleInstruction,
  isQuarantined,
  manualInstructionDefaults,
} from "@/lib/instruction-rules";
import { remoteContentFileDefaults } from "@/lib/remote-content";

describe("instruction quarantine", () => {
  it("external instructions arrive quarantined and invisible to agents", () => {
    const row = { server_id: "ani-id", ...externalInstructionDefaults() };
    expect(row.source).toBe("external");
    expect(isQuarantined(row)).toBe(true);
    expect(isAgentVisibleInstruction(row)).toBe(false);
  });

  it("approval is the only thing that makes an external instruction visible", () => {
    const held = { source: "external", server_id: "ani-id", approved_at: null };
    expect(isAgentVisibleInstruction(held)).toBe(false);
    expect(isAgentVisibleInstruction({ ...held, approved_at: "2026-12-10T19:30:00.000Z" })).toBe(true);
  });

  it("manual owner instructions are visible immediately and have no server", () => {
    const row = manualInstructionDefaults("2026-12-10T19:30:00.000Z", "owner-id");
    expect(row).toEqual({ source: "manual", server_id: null, approved_at: "2026-12-10T19:30:00.000Z", approved_by: "owner-id" });
    expect(isAgentVisibleInstruction(row)).toBe(true);
    expect(isQuarantined(row)).toBe(false);
  });

  it("labels sources by server name, manual, or a generic external fallback", () => {
    expect(instructionSourceLabel({ source: "external", serverName: "Ani" })).toBe("Ani");
    expect(instructionSourceLabel({ source: "external", serverName: "Zapier" })).toBe("Zapier");
    expect(instructionSourceLabel({ source: "manual", serverName: null })).toBe("Manual");
    expect(instructionSourceLabel({ source: "external", serverName: null })).toBe("External");
    expect(instructionSourceLabel({ source: "external", serverName: "  " })).toBe("External");
  });
});

describe("file safe defaults", () => {
  it("machine-created files default hidden and keep their source tag", () => {
    expect(remoteContentFileDefaults("inbox")).toEqual({ agent_visible: false, source: "inbox" });
    expect(remoteContentFileDefaults("conversation")).toEqual({ agent_visible: false, source: "conversation" });
    expect(remoteContentFileDefaults()).toEqual({ agent_visible: false, source: "remote" });
  });

  it("labels every file source, defaulting unknown rows to manual", () => {
    expect(["manual", "inbox", "remote", "conversation", "agent", "api"].map(fileSourceLabel))
      .toEqual(["Manual", "Inbox", "Remote", "Conversation", "Agent", "API"]);
    expect(fileSourceLabel(null)).toBe("Manual");
    expect(fileSourceLabel("something-new")).toBe("Manual");
  });
});
