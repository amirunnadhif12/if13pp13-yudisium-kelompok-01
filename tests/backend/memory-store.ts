import type { FileStore } from "../../src/server/storage";

/** Stands in for the bucket, so the suite never touches the shared Supabase project. */
export function createMemoryStore() {
  const files = new Map<string, { bytes: Buffer; mimeType: string }>();
  const failing = { put: false, remove: false };
  const store: FileStore = {
    async put(key, bytes, mimeType) {
      if (failing.put) throw new Error("Test storage unavailable");
      files.set(key, { bytes: Buffer.from(bytes), mimeType });
    },
    async get(key) { return files.get(key)?.bytes ?? null; },
    async remove(keys) {
      if (failing.remove) throw new Error("Test storage unavailable");
      for (const key of keys) files.delete(key);
    },
  };
  return { store, files, failing };
}
export const memory = createMemoryStore();
