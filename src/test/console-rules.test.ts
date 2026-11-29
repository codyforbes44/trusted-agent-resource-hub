import { describe, expect, it } from "vitest";
import { avatarStatus, consoleAgentRefusal } from "@/lib/console-rules";
import { remoteToolRefusal } from "@/lib/agent-dashboard-rules";
import { META_MODEL_ACTIVITY_TOOLS, metaDailyCapRefusal } from "@/lib/meta-model-rules";

describe("owner console rules", () => {
  it("refuses to act for a revoked or missing agent", () => {
    expect(consoleAgentRefusal({ revoked: true })).toMatch(/revoked/);
    expect(consoleAgentRefusal(null)).toMatch(/no longer exists/);
    expect(consoleAgentRefusal({ revoked: false })).toBeNull();
  });
  it("uses the agent's own remote grants", () => {
    expect(remoteToolRefusal({ enabled: true }, null, "ask")).toMatch(/isn't granted/);
    expect(remoteToolRefusal({ enabled: true }, { allowed_tools: ["ask", "say"] }, "session_link_mcp")).toMatch(/tool isn't granted/);
    expect(remoteToolRefusal({ enabled: true }, { allowed_tools: ["ask", "say"] }, "ask")).toBeNull();
  });
  it("counts console Meta calls toward the agent's daily cap", () => {
    expect(META_MODEL_ACTIVITY_TOOLS).toContain("console: ask_meta_model");
    expect(metaDailyCapRefusal(50, 50)).toMatch(/cap reached/);
  });
  it("shows an agent as active only if seen in the last 15 minutes", () => {
    const now = Date.parse("2026-11-29T23:00:00Z");
    expect(avatarStatus({ revoked: false, last_seen_at: "2026-11-29T22:50:00Z" }, now)).toBe("active");
    expect(avatarStatus({ revoked: false, last_seen_at: "2026-11-29T22:00:00Z" }, now)).toBe("idle");
    expect(avatarStatus({ revoked: true, last_seen_at: "2026-11-29T22:59:00Z" }, now)).toBe("revoked");
  });
});

import { textArgName } from "@/lib/console-rules";
describe("plain-text tool arguments", () => {
  it("fills Ani's required text field", () => {
    expect(textArgName({ type: "object", required: ["text"], properties: { text: { type: "string" } } })).toBe("text");
  });
  it("gives up when no single string field fits", () => {
    expect(textArgName({ properties: { limit: { type: "integer" } } })).toBeNull();
  });
});
