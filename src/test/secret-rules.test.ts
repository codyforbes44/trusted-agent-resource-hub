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
