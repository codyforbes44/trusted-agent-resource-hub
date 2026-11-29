// AES-GCM encryption for vault secrets. Key derived from VAULT_ENCRYPTION_KEY (server-only).
const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function getKey(): Promise<CryptoKey> {
  const raw = process.env["VAULT_ENCRYPTION_KEY"];
  if (!raw) throw new Error("Vault encryption key is not configured.");
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(raw));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(plain: string): Promise<string> {
  const key = await getKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plain)));
  return `v1:${toB64(iv)}:${toB64(ct)}`;
}

export async function decryptSecret(payload: string): Promise<string> {
  const [v, ivB64, ctB64] = payload.split(":");
  if (v !== "v1" || !ivB64 || !ctB64) throw new Error("Unrecognized secret format.");
  const key = await getKey();
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64(ivB64) as BufferSource },
    key,
    fromB64(ctB64) as BufferSource,
  );
  return dec.decode(pt);
}
