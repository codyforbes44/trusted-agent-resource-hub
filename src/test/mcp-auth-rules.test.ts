import { describe, expect, it } from "vitest";
import { classifyAuthFailure } from "@/lib/mcp-auth-rules";

const tok = (p: object) => `Bearer h.${btoa(JSON.stringify(p)).replace(/=+$/, "")}.s`;
const now = 1000;

describe("classifyAuthFailure", () => {
  it("missing token", () => expect(classifyAuthFailure(null, now).reason).toBe("missing_token"));
  it("garbage token", () => expect(classifyAuthFailure("Bearer abc", now).reason).toBe("invalid_token"));
  it("expired token", () => expect(classifyAuthFailure(tok({ exp: 10, aud: "authenticated", client_id: "c" }), now).reason).toBe("invalid_token"));
  it("wrong audience", () => expect(classifyAuthFailure(tok({ exp: 2000, aud: "other", client_id: "c" }), now).reason).toBe("wrong_audience"));
  it("missing client claim keeps account", () => {
    const r = classifyAuthFailure(tok({ exp: 2000, aud: "authenticated", email: "a@b.c" }), now);
    expect(r).toEqual({ reason: "missing_client_claim", clientId: null, account: "a@b.c" });
  });
});
