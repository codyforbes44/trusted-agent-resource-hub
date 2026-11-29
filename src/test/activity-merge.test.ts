import { describe, expect, it } from "vitest";
import { filterActivity, mergeActivity } from "@/lib/activity-merge";
import { formatWhen } from "@/lib/when";

const call = { id: "c1", agent_name: "June", tool: "list_files", resource: null, ok: true, detail: null, created_at: "2026-11-29T10:00:00Z" };
const fail = { id: "f1", created_at: "2026-11-29T11:00:00Z", reason: "bad_signature", client_id: "diag", account: "x@y.z", detail: null };
const AUTH = "__auth";

describe("activity merge", () => {
  it("default view includes auth failures, newest first, as their own type", () => {
    const rows = mergeActivity([call], [fail]);
    expect(rows.map((r) => r.kind)).toEqual(["auth_failure", "call"]);
  });
  it("shows failures even with no tool calls", () => expect(mergeActivity([], [fail])).toHaveLength(1));
  it("Auth failures filter shows only failures", () => {
    expect(filterActivity(mergeActivity([call], [fail]), undefined, AUTH, AUTH).map((r) => r.kind)).toEqual(["auth_failure"]);
  });
  it("tool filter shows only matching calls", () => {
    expect(filterActivity(mergeActivity([call], [fail]), undefined, "list_files", AUTH).map((r) => r.id)).toEqual(["c1"]);
  });
  it("agent filter works across both types", () => {
    expect(filterActivity(mergeActivity([call], [fail]), "diag", undefined, AUTH).map((r) => r.kind)).toEqual(["auth_failure"]);
  });
});

describe("formatWhen", () => {
  it("includes relative and absolute time", () => {
    expect(formatWhen("2020-01-02T03:04:00")).toMatch(/ago · 2020-01-02 03:04$/);
  });
});
