import { describe, expect, it } from "vitest";
import { bearerFrom, hashesMatch, instructionRefusal, needsRefresh, sha256Hex } from "@/lib/remote-rules";

describe("inbox secret check", () => {
  it("accepts the right secret and refuses wrong or missing ones", async () => {
    const stored = await sha256Hex("right-secret");
    expect(hashesMatch(await sha256Hex(bearerFrom("Bearer right-secret")!), stored)).toBe(true);
    expect(hashesMatch(await sha256Hex(bearerFrom("Bearer wrong")!), stored)).toBe(false);
    expect(bearerFrom(null)).toBeNull();
    expect(bearerFrom("Basic abc")).toBeNull();
  });
});

describe("instruction access", () => {
  it("refuses without a grant or with the switch off", () => {
    expect(instructionRefusal(null)).not.toBeNull();
    expect(instructionRefusal({ allow_instructions: false })).not.toBeNull();
    expect(instructionRefusal({ allow_instructions: true })).toBeNull();
  });
});

describe("token refresh", () => {
  it("refreshes only when the token expires within a minute", () => {
    const now = 1_000_000;
    expect(needsRefresh(now + 30_000, now)).toBe(true);
    expect(needsRefresh(now + 10 * 60_000, now)).toBe(false);
    expect(needsRefresh(undefined, now)).toBe(false);
  });
});
