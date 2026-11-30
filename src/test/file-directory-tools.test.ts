import { beforeEach, describe, expect, it, vi } from "vitest";
import listFiles from "@/lib/mcp/tools/list-files";
import readFile from "@/lib/mcp/tools/read-file";
import uploadFile from "@/lib/mcp/tools/upload-file";

const state = vi.hoisted(() => ({ access: "write", queries: [] as Array<{ table: string; filters: Array<[string, unknown]>; scope: string }>, inserts: [] as Array<Record<string, unknown>>, downloads: [] as string[] }));
const snowId = "2ea983e2-7a4a-4269-ae14-e1c04280a28b";
const own = { id: "own", agent_id: snowId, agent_visible: false, name: "own.md", folder: "Snow", storage_path: "snow/object", size_bytes: 10, mime_type: "text/markdown", updated_at: "2026-11-30" };
const other = { ...own, id: "other", agent_id: "june-id", agent_visible: true, storage_path: "june/object" };
const shared = { ...own, id: "shared", agent_id: null, agent_visible: true, storage_path: "owner/object" };

vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (tool: unknown) => tool, ToolError: class extends Error {} }));
vi.mock("@/lib/mcp/agent", () => ({
  log: vi.fn(),
  resolveAgent: async () => ({
    ownerId: "owner", agent: { id: snowId, name: "Snow", file_access: state.access },
    supabase: {
      from: (table: string) => {
        const query = { table, filters: [] as Array<[string, unknown]>, scope: "" };
        state.queries.push(query);
        const result = () => {
          if (table === "file_agent_shares") return { data: [], error: null };
          let files = [own, other, shared];
          // Interpret the actual emitted scope rather than silently accepting every query.
          if (query.scope) files = files.filter((f) => query.scope.includes(`agent_id.eq.${f.agent_id}`) || (f.agent_id === null && f.agent_visible && query.scope.includes("and(agent_id.is.null,agent_visible.eq.true)")));
          for (const [column, value] of query.filters) if (column === "id") files = files.filter((f) => f.id === value);
          return { data: files, error: null };
        };
        const builder = {
          select: (_columns: string) => builder,
          eq: (column: string, value: unknown) => { query.filters.push([column, value]); return builder; },
          or: (filter: string) => { query.scope = filter; return builder; },
          order: () => builder,
          limit: () => builder,
          ilike: () => builder,
          insert: (row: Record<string, unknown>) => { state.inserts.push(row); return builder; },
          single: async () => ({ data: { id: "new-file" }, error: null }),
          maybeSingle: async () => ({ data: result().data[0] ?? null, error: null }),
          then: (resolve: (value: ReturnType<typeof result>) => unknown) => Promise.resolve(result()).then(resolve),
        };
        return builder;
      },
      storage: { from: () => ({
        upload: async () => ({ error: null }),
        download: async (path: string) => { state.downloads.push(path); return { data: { text: async () => "own content" }, error: null }; },
      }) },
    },
  }),
}));

type Handler = { handler: (args: Record<string, string>, ctx: unknown) => Promise<unknown> };
const invoke = (tool: unknown, args: Record<string, string> = {}) => (tool as Handler).handler(args, {});

describe("MCP directory enforcement", () => {
  beforeEach(() => { state.access = "write"; state.queries = []; state.inserts = []; state.downloads = []; });

  it("lists own private files and shared unassigned files but not another agent's directory", async () => {
    expect(await invoke(listFiles)).toMatchObject({ structuredContent: { files: [expect.objectContaining({ id: "own" }), expect.objectContaining({ id: "shared" })] } });
    expect(state.queries.find((q) => q.table === "files")?.filters).toContainEqual(["owner_id", "owner"]);
  });

  it("does not download another agent's file even when its id is supplied", async () => {
    await expect(invoke(readFile, { file_id: "other" })).rejects.toThrow("File not found");
    expect(state.downloads).toEqual([]);
  });

  it("reads own private files through the scoped path", async () => {
    expect(await invoke(readFile, { file_id: "own" })).toMatchObject({ content: [{ type: "text", text: "own content" }] });
    expect(state.downloads).toEqual(["snow/object"]);
  });

  it("automatically assigns uploads and their storage path to the calling agent", async () => {
    await invoke(uploadFile, { name: "notes.md", content: "hello" });
    expect(state.inserts).toEqual([expect.objectContaining({ agent_id: snowId, folder: "Snow", agent_visible: false, storage_path: expect.stringMatching(new RegExp(`^owner/agents/${snowId}/`)) })]);
  });

  it("none blocks list, read and upload before accessing files", async () => {
    state.access = "none";
    await expect(invoke(listFiles)).rejects.toThrow("no file access");
    await expect(invoke(readFile, { file_id: "own" })).rejects.toThrow("no file access");
    await expect(invoke(uploadFile, { name: "notes.md", content: "hello" })).rejects.toThrow("write access");
    expect(state.queries).toEqual([]);
    expect(state.inserts).toEqual([]);
    expect(state.downloads).toEqual([]);
  });
});