const TIMEOUT_MS = 15_000;

export interface FileStore {
  put(key: string, bytes: Uint8Array, mimeType: string): Promise<void>;
  /** Returns null when the file is not in the bucket. Any other failure throws. */
  get(key: string): Promise<Buffer | null>;
  remove(keys: readonly string[]): Promise<void>;
}

/** A draft keeps its id when it becomes a sent document, so sending never has to move the file. */
export const documentKey = (id: string) => `berkas/${id}`;
/** Every upload gets its own key, so an old photo is never served under a new address. */
export const avatarKey = (userId: string, updatedAt: Date) => `foto-profil/${userId}/${updatedAt.getTime()}`;

export function createSupabaseStore(env: NodeJS.ProcessEnv): FileStore {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: secret, SUPABASE_STORAGE_BUCKET: bucket } = env;
  if (!url || !secret || !bucket) throw new Error("SUPABASE_URL, SUPABASE_SECRET_KEY and SUPABASE_STORAGE_BUCKET are required");
  const base = `${new URL(url).origin}/storage/v1/object`;
  const path = (key: string) => [bucket, ...key.split("/")].map(encodeURIComponent).join("/");
  const send = (address: string, init: RequestInit & { headers?: Record<string, string> }) =>
    fetch(`${base}/${address}`, { ...init, headers: { ...init.headers, apikey: secret }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });

  async function failure(action: string, response: Response) {
    const body = await response.json().catch(() => null) as { code?: string; error?: string } | null;
    const reason = body?.code ?? body?.error ?? "unknown";
    return { reason, error: new Error(`Storage ${action} failed: ${response.status} ${reason}`) };
  }

  return {
    async put(key, bytes, mimeType) {
      const response = await send(path(key), {
        method: "POST",
        headers: { "Content-Type": mimeType, "x-upsert": "true" },
        body: new Uint8Array(bytes),
      });
      if (!response.ok) throw (await failure("upload", response)).error;
    },
    async get(key) {
      const response = await send(`authenticated/${path(key)}`, { method: "GET" });
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      const { reason, error } = await failure("download", response);
      // Storage answers 400 for a missing file. A missing bucket has another code and must not look like a missing file.
      if (reason === "NoSuchKey" || reason === "not_found") return null;
      throw error;
    },
    async remove(keys) {
      if (keys.length === 0) return;
      const response = await send(encodeURIComponent(bucket), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes: keys }),
      });
      if (!response.ok) throw (await failure("delete", response)).error;
    },
  };
}

let store: FileStore | undefined;

export function fileStore(): FileStore {
  return store ??= createSupabaseStore(process.env);
}

/** Lets tests run without the shared bucket. */
export function replaceFileStore(replacement: FileStore) {
  store = replacement;
}

/** The database already holds the truth, so a file that cannot be removed only wastes space. */
export async function discardFiles(keys: readonly string[]) {
  if (keys.length === 0) return;
  try {
    await fileStore().remove(keys);
  } catch (error) {
    console.error(JSON.stringify({ event: "FILE_CLEANUP_FAILED", files: keys.length, reason: error instanceof Error ? error.message : "unknown" }));
  }
}
