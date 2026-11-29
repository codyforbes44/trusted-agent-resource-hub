import { describe, expect, it } from "vitest";
import { getSecretForAgent, type SecretLookup } from "@/lib/secret-rules";

function deps(logs: Array<[boolean, string | undefined]>): SecretLookup {
  const rows: Record<string, { id: string; ciphertext: string }> = {
    MODEL_API_KEY: { id: "m", ciphertext: "enc-model" },
    OTHER_KEY: { id: "o", ciphertext: "enc-other" },
  };
  return {
    find: async (n) => rows[n] ?? null,
    isGranted: async () => true, // grants exist for both
    decrypt: async (c) => `plain:${c}`,
    log: async (ok, detail) => void logs.push([ok, detail]),
  };
}

describe("get_secret denylist", () => {
  it("denies MODEL_API_KEY even when granted, and logs the denial", async () => {
    const logs: Array<[boolean, string | undefined]> = [];
    expect(await getSecretForAgent("MODEL_API_KEY", deps(logs))).toEqual({ ok: false, reason: "protected" });
    expect(await getSecretForAgent(" model_api_key ", deps(logs))).toEqual({ ok: false, reason: "protected" });
    expect(logs.every(([ok]) => !ok)).toBe(true);
  });
  it("still returns another granted secret", async () => {
    const logs: Array<[boolean, string | undefined]> = [];
    expect(await getSecretForAgent("OTHER_KEY", deps(logs))).toEqual({ ok: true, value: "plain:enc-other" });
    expect(logs).toEqual([[true, undefined]]);
  });
});

describe("agent dashboard access", () => {
  it("refuses an ungranted secret", async () => {
    const logs: Array<[boolean, string | undefined]> = [];
    const d = { ...deps(logs), isGranted: async () => false };
    expect(await getSecretForAgent("OTHER_KEY", d)).toEqual({ ok: false, reason: "not_granted" });
    expect(logs).toEqual([[false, "Not granted"]]);
  });
  it("sends revoked agents to the revoked page and unlinked accounts to the notice", async () => {
    const { dashboardAccess, fileActions } = await import("@/lib/agent-dashboard-rules");
    expect(dashboardAccess(false, { revoked: true })).toBe("revoked");
    expect(dashboardAccess(false, { revoked: false })).toBe("agent");
    expect(dashboardAccess(false, null)).toBe("none");
    expect(dashboardAccess(true, null)).toBe("owner");
    expect(fileActions("none")).toEqual({ read: false, write: false });
    expect(fileActions("read")).toEqual({ read: true, write: false });
    expect(fileActions("write")).toEqual({ read: true, write: true });
  });
});

describe("agent tool page", () => {
  it("runs only granted, enabled tools", async () => {
    const { remoteToolRefusal } = await import("@/lib/agent-dashboard-rules");
    expect(remoteToolRefusal(null, null, "ask")).toMatch(/isn't granted/);
    expect(remoteToolRefusal({ enabled: false }, { allowed_tools: null }, "ask")).toMatch(/turned this server off/);
    expect(remoteToolRefusal({ enabled: true }, { allowed_tools: ["say"] }, "ask")).toMatch(/tool isn't granted/);
    expect(remoteToolRefusal({ enabled: true }, { allowed_tools: ["ask"] }, "ask")).toBeNull();
    expect(remoteToolRefusal({ enabled: true }, { allowed_tools: null }, "anything")).toBeNull();
  });
});
