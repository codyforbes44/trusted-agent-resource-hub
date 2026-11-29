import { describe, expect, it } from "vitest";
import { metaDailyCapRefusal, metaRefusal, metaText, newAgentMetaModelDefaults, parseMetaDailyCap, utcDayStart } from "@/lib/meta-model-rules";

describe("meta model rules", () => {
  it("refuses agents without the switch", () => {
    expect(metaRefusal({ allow_meta_model: false })).toMatch(/not allowed/);
    expect(metaRefusal({ allow_meta_model: true })).toBeNull();
  });
  it("reads reply text from message output, skipping reasoning", () => {
    expect(metaText({ output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: "Hi there, friend!" }] }] })).toBe("Hi there, friend!");
  });
  it("makes Meta access opt-in with a 50-call default for every new agent", () => {
    expect(newAgentMetaModelDefaults()).toEqual({ allow_meta_model: false, meta_model_daily_cap: 50 });
  });
  it("allows call 50 but refuses the next call with a clear UTC-daily error", () => {
    expect(metaDailyCapRefusal(49, 50)).toBeNull();
    expect(metaDailyCapRefusal(50, 50)).toContain("Daily Meta model cap reached (50 calls per UTC day)");
    expect(metaDailyCapRefusal(0, 0)).toContain("Daily Meta model cap reached");
  });
  it("starts each usage window at UTC midnight", () => {
    expect(utcDayStart(new Date("2026-11-29T22:37:00Z"))).toBe("2026-11-29T00:00:00.000Z");
  });
  it("accepts only whole, non-negative owner cap values", () => {
    expect(parseMetaDailyCap("50")).toBe(50);
    expect(parseMetaDailyCap("0")).toBe(0);
    expect(parseMetaDailyCap("-1")).toBeNull();
    expect(parseMetaDailyCap("1.5")).toBeNull();
  });
});
