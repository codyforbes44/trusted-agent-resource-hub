import { describe, expect, it } from "vitest";
import { interactionSchema, momentSchema, pickupReplies, repliesSchema, startTab, visitorPostSchema } from "@/lib/game-rules";

describe("game rules", () => {
  it("accepts known moment events and rejects others", () => {
    expect(momentSchema.safeParse({ k: "abcdef123456", event: "arrived", guest: "Mia" }).success).toBe(true);
    expect(momentSchema.safeParse({ k: "abcdef123456", event: "delete_everything" }).success).toBe(false);
  });
  it("requires a game code", () => {
    expect(momentSchema.safeParse({ event: "arrived" }).success).toBe(false);
    expect(interactionSchema.safeParse({ k: "short", who: "Leila", said: "hi" }).success).toBe(false);
  });
  it("caps what was said", () => {
    expect(interactionSchema.safeParse({ k: "abcdef123456", who: "Leila", said: "x".repeat(2001) }).success).toBe(false);
  });
  it("only hands out replied, undelivered replies for that guest", () => {
    const rows = [
      { id: 1, status: "replied", guest: "Mia", scene: "Beach" },
      { id: 2, status: "delivered", guest: "Mia", scene: "Beach" },
      { id: 3, status: "pending", guest: "Mia", scene: "Beach" },
      { id: 4, status: "replied", guest: "Tom", scene: "Beach" },
      { id: 5, status: "replied", guest: "mia", scene: "Villa" },
    ];
    expect(pickupReplies(rows, "Mia", null).map((r) => r.id)).toEqual([1, 5]);
    expect(pickupReplies(rows, "Mia", "Beach").map((r) => r.id)).toEqual([1]);
  });
  it("parses ack and pickup", () => {
    expect(repliesSchema.safeParse({ k: "abcdef123456", ack: "12" }).success).toBe(true);
    expect(repliesSchema.safeParse({ k: "abcdef123456" }).success).toBe(false);
  });
  it("visitors may only write guestbook or Ask Leila", () => {
    expect(visitorPostSchema.safeParse({ k: "abcdef123456", kind: "news", author: "x", body: "y" }).success).toBe(false);
    expect(visitorPostSchema.safeParse({ k: "abcdef123456", kind: "guestbook", author: "x", body: "y" }).success).toBe(true);
  });
  it("falls back to the news tab", () => {
    expect(startTab("replies")).toBe("replies");
    expect(startTab("bogus")).toBe("news");
  });
});

import { canChat, checkPass, isOnline, linkBetween, nameKey, sendChatSchema } from "@/lib/game-rules";
describe("friends and chat rules", () => {
  it("matches names ignoring case and spaces", () => { expect(nameKey("  Miya  Rose ")).toBe(nameKey("miya rose")); });
  it("online means seen in the last 5 minutes", () => {
    const now = Date.now();
    expect(isOnline(new Date(now - 60_000).toISOString(), now)).toBe(true);
    expect(isOnline(new Date(now - 6 * 60_000).toISOString(), now)).toBe(false);
    expect(isOnline(null, now)).toBe(false);
  });
  it("a pass is required and must match the claimed name", () => {
    expect(checkPass(null, null)).toBe("claim");
    expect(checkPass({ pass_hash: null, blocked: false }, null)).toBe("claim");
    expect(checkPass({ pass_hash: "h", blocked: false }, "h")).toBe("ok");
    expect(checkPass({ pass_hash: "h", blocked: false }, "x")).toBe("in_use");
    expect(checkPass({ pass_hash: "h", blocked: false }, null)).toBe("in_use");
  });
  it("blocked names are refused", () => { expect(checkPass({ pass_hash: "h", blocked: true }, "h")).toBe("blocked"); });
  it("only accepted friends can chat", () => {
    const rows = [{ requester_id: "a", addressee_id: "b", status: "pending" }, { requester_id: "c", addressee_id: "a", status: "accepted" }];
    expect(canChat(linkBetween(rows, "b", "a"))).toBe(false);
    expect(canChat(linkBetween(rows, "a", "c"))).toBe(true);
    expect(canChat(linkBetween(rows, "a", "z"))).toBe(false);
  });
  it("chat messages are capped at 500 characters", () => {
    const base = { k: "abcdefghij", guest: "Cody", pass: "p".repeat(32), with: "Miya" };
    expect(sendChatSchema.safeParse({ ...base, body: "x".repeat(500) }).success).toBe(true);
    expect(sendChatSchema.safeParse({ ...base, body: "x".repeat(501) }).success).toBe(false);
  });
});
