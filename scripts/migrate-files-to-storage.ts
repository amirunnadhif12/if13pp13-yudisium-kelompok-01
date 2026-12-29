/**
 * Copies files that are still stored in the database to Supabase Storage, then reads each one back and compares it.
 * Never changes the database, and skips files that already match, so it is safe to run again.
 * Usage: npm run files:migrate            (report only)
 *        npm run files:migrate -- --apply (copy)
 */
import { createHash } from "node:crypto";
import { eq, isNotNull } from "drizzle-orm";
import { connectDatabase } from "../src/server/db";
import { applicationDocumentContents, applicationDraftDocuments, applicationDocuments, userProfiles } from "../src/server/db/schema";
import { avatarKey, documentKey, fileStore } from "../src/server/storage";

type Source = { group: string; key: string; mimeType: string; read: () => Promise<Buffer | null | undefined> };
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

async function main() {
  const apply = process.argv.includes("--apply");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const { db, close } = connectDatabase(url);
  try {
    const documents = await db.select({ id: applicationDocuments.id, mimeType: applicationDocuments.mimeType })
      .from(applicationDocuments).innerJoin(applicationDocumentContents, eq(applicationDocumentContents.documentId, applicationDocuments.id));
    const drafts = await db.select({ id: applicationDraftDocuments.id, mimeType: applicationDraftDocuments.mimeType })
      .from(applicationDraftDocuments).where(isNotNull(applicationDraftDocuments.content));
    const avatars = await db.select({ userId: userProfiles.userId, mimeType: userProfiles.avatarMimeType, updatedAt: userProfiles.avatarUpdatedAt })
      .from(userProfiles).where(isNotNull(userProfiles.avatar));
    const sources: Source[] = [
      ...documents.map(({ id, mimeType }) => ({ group: "dokumen", key: documentKey(id), mimeType, read: async () =>
        (await db.select({ bytes: applicationDocumentContents.content }).from(applicationDocumentContents).where(eq(applicationDocumentContents.documentId, id)))[0]?.bytes })),
      ...drafts.map(({ id, mimeType }) => ({ group: "draft", key: documentKey(id), mimeType, read: async () =>
        (await db.select({ bytes: applicationDraftDocuments.content }).from(applicationDraftDocuments).where(eq(applicationDraftDocuments.id, id)))[0]?.bytes })),
      ...avatars.flatMap(({ userId, mimeType, updatedAt }) => (mimeType && updatedAt ? [{ group: "foto profil", key: avatarKey(userId, updatedAt), mimeType, read: async () =>
        (await db.select({ bytes: userProfiles.avatar }).from(userProfiles).where(eq(userProfiles.userId, userId)))[0]?.bytes }] : [])),
    ];

    const result: Record<string, { total: number; matched: number; copied: number; missing: number; failed: number }> = {};
    const queue = [...sources];
    async function work() {
      for (let source = queue.shift(); source; source = queue.shift()) {
        const row = result[source.group] ??= { total: 0, matched: 0, copied: 0, missing: 0, failed: 0 };
        row.total++;
        try {
          const bytes = await source.read();
          if (!bytes) continue; // Deleted or replaced while this was running.
          const expected = digest(bytes);
          const stored = await fileStore().get(source.key);
          if (stored && digest(stored) === expected) { row.matched++; continue; }
          if (!apply) { row.missing++; continue; }
          await fileStore().put(source.key, bytes, source.mimeType);
          const copy = await fileStore().get(source.key);
          if (!copy || digest(copy) !== expected) throw new Error("copy does not match");
          row.copied++;
        } catch (error) {
          row.failed++;
          console.error(source.key, error instanceof Error ? error.message : "unknown");
        }
      }
    }
    await Promise.all(Array.from({ length: 4 }, work));
    console.table(result);
    if (Object.values(result).some(({ failed }) => failed > 0)) process.exitCode = 1;
    if (!apply) console.info("Laporan saja. Tambahkan --apply untuk menyalin.");
  } finally { await close(); }
}

main().catch((error: unknown) => {
  console.error("FILE_MIGRATION_FAILED", error instanceof Error ? error.message : "");
  process.exitCode = 1;
});
