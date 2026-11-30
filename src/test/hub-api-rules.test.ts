import { describe, expect, it } from "vitest";
import { buildExternalUrl, hubKeyRefusal, isMethodAllowed, looksLikeHubKey } from "@/lib/hub-api-rules";

describe("hub API keys", () => {
  const now = Date.parse("2026-11-30T00:00:00Z");
  it("accepts an active key", () => expect(hubKeyRefusal({ revoked_at: null, expires_at: null }, now)).toBeNull());
  it("refuses a revoked key", () => expect(hubKeyRefusal({ revoked_at: "2026-11-29T00:00:00Z", expires_at: null }, now)).toMatch(/revoked/));
  it("refuses an expired key", () => expect(hubKeyRefusal({ revoked_at: null, expires_at: "2026-11-29T00:00:00Z" }, now)).toMatch(/expired/));
  it("refuses an unknown key", () => expect(hubKeyRefusal(null, now)).toMatch(/Unknown/));
  it("recognises only hub_ keys", () => {
    expect(looksLikeHubKey("hub_abcdefghijklmnopqrstuv")).toBe(true);
    expect(looksLikeHubKey("eyJhbGciOi.jwt.token")).toBe(false);
  });
});

describe("external API relay", () => {
  it("keeps requests on the saved base URL", () => {
    expect(buildExternalUrl("https://api.example.com/v1", "/users?x=1")).toBe("https://api.example.com/v1/users?x=1");
    expect(() => buildExternalUrl("https://api.example.com/v1", "https://evil.com/x")).toThrow();
    expect(() => buildExternalUrl("https://api.example.com/v1", "//evil.com/x")).toThrow();
    expect(() => buildExternalUrl("https://api.example.com/v1", "../admin")).toThrow();
    expect(() => buildExternalUrl("https://api.example.com/v1", "%2e%2e/admin")).toThrow();
  });
  it("adds a query-parameter key", () => {
    expect(buildExternalUrl("https://api.example.com", "items", { name: "api_key", value: "k" })).toBe("https://api.example.com/items?api_key=k");
  });
  it("read-only grants allow only GET/HEAD", () => {
    expect(isMethodAllowed(["GET", "HEAD"], "get")).toBe(true);
    expect(isMethodAllowed(["GET", "HEAD"], "POST")).toBe(false);
    expect(isMethodAllowed(null, "DELETE")).toBe(true);
  });
});
