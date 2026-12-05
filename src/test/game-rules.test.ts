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
