import { describe, expect, it } from "vitest";
import { forwardRefusal, saveRefusal, sendsAsLink, MAX_FILE_BYTES, INLINE_MAX_BYTES } from "@/lib/mcp/file-forward-rules";

const ok = { allowFiles: true, fileAccess: "read", file: { agent_visible: true, size_bytes: 100 }, inlineBytesSoFar: 0 };
const sized = (n: number) => ({ ...ok, file: { agent_visible: true, size_bytes: n } });

describe("sending stored files to remote servers", () => {
  it("allows a readable visible file when the switch is on", () => expect(forwardRefusal(ok)).toBeNull());
  it("refuses when the switch is off", () => expect(forwardRefusal({ ...ok, allowFiles: false })).not.toBeNull());
  it("refuses an agent without file access", () => expect(forwardRefusal({ ...ok, fileAccess: "none" })).not.toBeNull());
  it("refuses a file hidden from agents", () =>
    expect(forwardRefusal({ ...ok, file: { agent_visible: false, size_bytes: 100 } })).not.toBeNull());
  it("refuses a file over 50 MB", () => expect(forwardRefusal(sized(MAX_FILE_BYTES + 1))).not.toBeNull());
  it("sends small files inline and large files as a link", () => {
    expect(sendsAsLink(INLINE_MAX_BYTES)).toBe(false);
    expect(sendsAsLink(INLINE_MAX_BYTES + 1)).toBe(true);
  });
  it("allows a 30 MB file as a link even after inline files", () =>
    expect(forwardRefusal({ ...sized(30e6), inlineBytesSoFar: 19e6 })).toBeNull());
  it("refuses when inline files in one call go over 20 MB", () =>
    expect(forwardRefusal({ ...sized(2e6), inlineBytesSoFar: 19e6 })).not.toBeNull());
});

describe("saving a remote result as a file", () => {
  it("needs read-and-write access", () => {
    expect(saveRefusal("write")).toBeNull();
    expect(saveRefusal("read")).not.toBeNull();
    expect(saveRefusal("none")).not.toBeNull();
  });
});
