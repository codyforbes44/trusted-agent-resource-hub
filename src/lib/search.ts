/** Merge a search-param patch, dropping keys whose value is undefined (exactOptionalPropertyTypes-safe). */
export function mergeSearch<T extends Record<string, string>>(prev: Partial<T>, patch: { [K in keyof T]?: string | undefined }): Partial<T> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(prev)) if (typeof v === "string") out[k] = v;
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete out[k];
    else out[k] = v;
  }
  return out as Partial<T>;
}
