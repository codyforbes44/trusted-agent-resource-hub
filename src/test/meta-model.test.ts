import { describe, expect, it } from "vitest";
import { metaRefusal, metaText } from "@/lib/meta-model-rules";

describe("meta model rules", () => {
  it("refuses agents without the switch", () => {
    expect(metaRefusal({ allow_meta_model: false })).toMatch(/not allowed/);
    expect(metaRefusal({ allow_meta_model: true })).toBeNull();
  });
  it("reads reply text from message output, skipping reasoning", () => {
    expect(metaText({ output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: "Hi there, friend!" }] }] })).toBe("Hi there, friend!");
  });
});
