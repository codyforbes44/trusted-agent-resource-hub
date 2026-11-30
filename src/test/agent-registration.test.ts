import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { resolveAgent } from "@/lib/mcp/agent";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
  insert: vi.fn(),
  single: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@/lib/mcp/supabase", () => ({ supabaseForUser: () => mocks }));

const ctx = {
  isAuthenticated: () => true,
  getUserId: () => "owner-id",
  getClientId: () => "new-client-id",
} as unknown as ToolContext;

describe("MCP agent registration", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.rpc.mockResolvedValue({ data: true });
    for (const fn of [mocks.from, mocks.select, mocks.eq, mocks.insert, mocks.update]) {
      fn.mockReturnValue(mocks);
    }
  });

  it("explicitly registers a new agent with no file access and unchanged Meta defaults", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null });
    mocks.single.mockImplementation(async () => ({
      data: { id: "new-agent-id", ...mocks.insert.mock.calls[0]?.[0], revoked: false },
      error: null,
    }));

    const session = await resolveAgent(ctx);

    expect(mocks.insert).toHaveBeenCalledExactlyOnceWith({
      owner_id: "owner-id",
      client_id: "new-client-id",
      name: "Agent new-clie",
      file_access: "none",
      last_seen_at: expect.any(String),
      allow_meta_model: false,
      meta_model_daily_cap: 50,
    });
    expect(session.agent.file_access).toBe("none");
    expect(mocks.from.mock.calls.map(([table]) => table)).toEqual(["agents", "agents"]);
  });

  it.each(["read", "write", "none"])("preserves an existing agent's %s file access", async (fileAccess) => {
    mocks.maybeSingle.mockResolvedValue({
      data: { id: "existing-agent-id", name: "Existing", file_access: fileAccess, revoked: false },
    });

    const session = await resolveAgent(ctx);

    expect(session.agent.file_access).toBe(fileAccess);
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({ last_seen_at: expect.any(String) });
  });
});