import { describe, expect, it, vi, beforeEach } from "vitest";

const updates: { table: string; values: Record<string, unknown>; filters: [string, unknown][] }[] = [];
let keyRow: Record<string, unknown> | null = null;

function builder(table: string) {
  const b: any = {
    _filters: [] as [string, unknown][],
    select: () => b, gte: () => b,
    eq: (c: string, v: unknown) => { b._filters.push([c, v]); return b; },
    maybeSingle: async () => ({ data: keyRow }),
    update: (values: Record<string, unknown>) => { const u = { table, values, filters: b._filters }; updates.push(u); return b; },
    then: (r: (v: unknown) => void) => r({ count: 0, error: null }),
  };
  return b;
}
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (t: string) => builder(t) } }));

const { authenticateHubKey } = await import("@/lib/hub-api.server");
const token = "hub_" + "a".repeat(43);
const base = { id: "k1", owner_id: "o1", name: "Wren", expires_at: null, revoked_at: null };

describe("API key check-in", () => {
  beforeEach(() => { updates.length = 0; });
  it("a key linked to an agent updates that agent's last seen time", async () => {
    keyRow = { ...base, agent_id: "agent-wren" };
    await authenticateHubKey(token);
    const a = updates.find((u) => u.table === "agents");
    expect(a?.values["last_seen_at"]).toBeTypeOf("string");
    expect(a?.filters).toContainEqual(["id", "agent-wren"]);
  });
  it("an unlinked key touches no agent", async () => {
    keyRow = { ...base, agent_id: null };
    await authenticateHubKey(token);
    expect(updates.some((u) => u.table === "agents")).toBe(false);
  });
});
