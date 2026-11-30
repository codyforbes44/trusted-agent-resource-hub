import { describe, expect, it } from "vitest";
import { agentStoragePath, agentUploadDirectory, canAccessAgentFile } from "@/lib/file-directory-rules";
import { forwardRefusal } from "@/lib/mcp/file-forward-rules";
import { voiceFileRefusal } from "@/lib/voice-rules";

const snow = { id: "snow-id", name: "Snow" };
const own = { agent_id: snow.id, agent_visible: false };
const other = { agent_id: "june-id", agent_visible: true };

describe("per-agent file directories", () => {
  it("an agent sees its own directory files even without global visibility", () => {
    expect(canAccessAgentFile("read", snow.id, own)).toBe(true);
  });
  it("another agent's directory cannot be listed or read even if agent_visible is true", () => {
    expect(canAccessAgentFile("read", snow.id, other)).toBe(false);
    expect(canAccessAgentFile("write", snow.id, other)).toBe(false);
  });
  it("unassigned agent_visible files remain shared", () => {
    expect(canAccessAgentFile("read", snow.id, { agent_id: null, agent_visible: true })).toBe(true);
    expect(canAccessAgentFile("read", snow.id, { agent_id: null, agent_visible: false })).toBe(false);
  });
  it("the owner can share a specific private directory file with another agent", () => {
    expect(canAccessAgentFile("read", snow.id, { ...other, agent_visible: false }, true)).toBe(true);
  });
  it("file_access none blocks own, global, and specifically shared files", () => {
    expect(canAccessAgentFile("none", snow.id, own)).toBe(false);
    expect(canAccessAgentFile("none", snow.id, { agent_id: null, agent_visible: true })).toBe(false);
    expect(canAccessAgentFile("none", snow.id, other, true)).toBe(false);
  });
  it("upload automatically assigns the uploading agent and defaults to its name", () => {
    expect(agentUploadDirectory(snow)).toEqual({ agent_id: "snow-id", folder: "Snow" });
  });
  it("requested folders cannot escape the uploading agent's directory", () => {
    expect(agentUploadDirectory(snow, "June")).toEqual({ agent_id: "snow-id", folder: "Snow/June" });
    expect(agentUploadDirectory(snow, "Snow/Campaigns")).toEqual({ agent_id: "snow-id", folder: "Snow/Campaigns" });
    expect(() => agentUploadDirectory(snow, "../June")).toThrow();
    expect(() => agentUploadDirectory(snow, "/June")).toThrow();
    expect(() => agentUploadDirectory(snow, "Snow\\June")).toThrow();
  });
  it("storage uses a stable agent-record directory, not a name or shared pool", () => {
    expect(agentStoragePath("owner", "snow-id", "notes.md")).toMatch(/^owner\/agents\/snow-id\/[^/]+-notes\.md$/);
    expect(() => agentStoragePath("owner", "snow-id", "../notes.md")).toThrow();
  });
  it("absent files remain inaccessible", () => {
    expect(canAccessAgentFile("write", snow.id, null, true)).toBe(false);
  });
  it("directory-scoped own files can be forwarded only when remote file sending is allowed", () => {
    const file = { agent_visible: false, size_bytes: 100 };
    expect(forwardRefusal({ allowFiles: true, fileAccess: "read", file, directoryScoped: true, inlineBytesSoFar: 0 })).toBeNull();
    expect(forwardRefusal({ allowFiles: false, fileAccess: "read", file, directoryScoped: true, inlineBytesSoFar: 0 })).not.toBeNull();
  });
  it("voice can read directory-scoped own text files without loosening none", () => {
    const file = { agent_visible: false, size_bytes: 100, mime_type: "text/markdown" };
    expect(voiceFileRefusal("read", file, true)).toBeNull();
    expect(voiceFileRefusal("none", file, true)).not.toBeNull();
  });
});