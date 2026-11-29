/** Secrets no agent may ever read, whatever grants exist. Compared case-insensitively. */
export const PROTECTED_SECRET_NAMES = ["MODEL_API_KEY"] as const;

export function isProtectedSecret(name: string): boolean {
  const n = name.trim().toUpperCase();
  return PROTECTED_SECRET_NAMES.some((p) => p === n);
}

export type SecretLookup = {
  find: (name: string) => Promise<{ id: string; ciphertext: string } | null>;
  isGranted: (secretId: string) => Promise<boolean>;
  decrypt: (ciphertext: string) => Promise<string>;
  log: (ok: boolean, detail?: string) => Promise<void>;
};

export type SecretResult = { ok: true; value: string } | { ok: false; reason: "protected" | "not_granted" };

/** Core get_secret decision: denylist first, then grant check. */
export async function getSecretForAgent(name: string, d: SecretLookup): Promise<SecretResult> {
  if (isProtectedSecret(name)) {
    await d.log(false, "Protected secret: never shared with agents");
    return { ok: false, reason: "protected" };
  }
  const secret = await d.find(name);
  if (!secret || !(await d.isGranted(secret.id))) {
    await d.log(false, "Not granted");
    return { ok: false, reason: "not_granted" };
  }
  const value = await d.decrypt(secret.ciphertext);
  await d.log(true);
  return { ok: true, value };
}
