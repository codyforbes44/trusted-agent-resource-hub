import { describe, expect, it } from "vitest";
import { classifyAuthFailure } from "@/lib/mcp-auth-rules";

const tok = (p: object) => `Bearer h.${btoa(JSON.stringify(p)).replace(/=+$/, "")}.s`;
const now = 1000;
const iss = "https://ref.supabase.co/auth/v1";
const good = { exp: 2000, aud: "authenticated", iss, client_id: "c", email: "a@b.c" };
const opts = { now, issuer: iss, signature: "valid" as const };

describe("classifyAuthFailure", () => {
  it("missing token", () => expect(classifyAuthFailure(null, opts).reason).toBe("missing_token"));
  it("malformed token", () => expect(classifyAuthFailure("Bearer abc", opts).reason).toBe("malformed_token"));
  it("bad signature wins over other claims and keeps ids", () => {
    const r = classifyAuthFailure(tok({ ...good, exp: 10 }), { ...opts, signature: "invalid" });
    expect(r).toMatchObject({ reason: "bad_signature", clientId: "c", account: "a@b.c" });
  });
  it("expired token", () => expect(classifyAuthFailure(tok({ ...good, exp: 10 }), opts).reason).toBe("token_expired"));
  it("wrong issuer", () => expect(classifyAuthFailure(tok({ ...good, iss: "https://x.lovable.cloud/auth/v1" }), opts).reason).toBe("wrong_issuer"));
  it("wrong audience", () => expect(classifyAuthFailure(tok({ ...good, aud: "other" }), opts).reason).toBe("wrong_audience"));
  it("missing client claim keeps account", () => {
    const { client_id: _c, ...noClient } = good;
    expect(classifyAuthFailure(tok(noClient), opts)).toMatchObject({ reason: "missing_client_claim", clientId: null, account: "a@b.c" });
  });
  it("never includes the token", () => {
    const h = tok(good);
    expect(JSON.stringify(classifyAuthFailure(h, { ...opts, signature: "invalid" }))).not.toContain(h.slice(7));
  });
});
