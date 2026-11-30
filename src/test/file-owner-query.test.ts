import { describe, expect, it, vi } from "vitest";
import { filesQuery } from "@/lib/hub-queries";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: (projection: string) => ({
        order: async () => projection.includes("agents!files_agent_id_fkey(name)")
          ? { data: [{ id: "snow-file", agent_id: "snow", agents: { name: "Snow" }, file_agent_shares: [{ agent_id: "june" }] }], error: null }
          : { data: null, error: new Error("More than one files/agents relationship") },
      }),
    }),
  },
}));

describe("owner file directory query", () => {
  it("resolves the owning agent independently from the agents sharing a file", async () => {
    const read = filesQuery.queryFn;
    if (!read) throw new Error("Missing files query");
    const files = await read({} as Parameters<typeof read>[0]);
    expect(files).toEqual([{ id: "snow-file", agent_id: "snow", agents: { name: "Snow" }, file_agent_shares: [{ agent_id: "june" }] }]);
  });
});