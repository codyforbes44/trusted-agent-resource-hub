import { describe, expect, it } from "vitest";
import { forwardRefusal, MAX_FILE_BYTES } from "@/lib/mcp/file-forward-rules";

const ok = { allowFiles: true, fileAccess: "read", file: { agent_visible: true, size_bytes: 100 }, bytesSoFar: 0 };

describe("sending stored files to remote servers", () => {
  it("allows a readable visible file when the switch is on", () => expect(forwardRefusal(ok)).toBeNull());
  it("refuses when the switch is off", () => expect(forwardRefusal({ ...ok, allowFiles: false })).not.toBeNull());
  it("refuses an agent without file access", () => expect(forwardRefusal({ ...ok, fileAccess: "none" })).not.toBeNull());
  it("refuses a file hidden from agents", () =>
    expect(forwardRefusal({ ...ok, file: { agent_visible: false, size_bytes: 100 } })).not.toBeNull());
  it("refuses a file over 10 MB", () =>
    expect(forwardRefusal({ ...ok, file: { agent_visible: true, size_bytes: MAX_FILE_BYTES + 1 } })).not.toBeNull());
  it("refuses when one call goes over 20 MB", () =>
    expect(forwardRefusal({ ...ok, file: { agent_visible: true, size_bytes: 6e6 }, bytesSoFar: 15e6 })).not.toBeNull());
});
