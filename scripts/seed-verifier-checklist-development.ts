import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { connectDatabase } from "../src/server/db";
import {
  applicationDocumentContents,
  applicationDocuments,
  applicationUnitReviews,
  users,
  yudisiumApplications,
  yudisiumPeriods,
} from "../src/server/db/schema";
import type { PeriodRequirements } from "../src/lib/yudisium-requirements";
import type { VerifierUnit } from "../src/lib/auth-types";

const units: VerifierUnit[] = ["perpustakaan", "akademik", "kaprodi", "keuangan", "laboratorium", "kemahasiswaan"];
const examples: Record<VerifierUnit, PeriodRequirements[VerifierUnit]> = {
  perpustakaan: [
    { name: "Surat bebas pinjam perpustakaan", instructions: "Unggah surat bebas pinjam yang diterbitkan perpustakaan." },
    { name: "Bukti penyerahan skripsi", instructions: "Unggah bukti penyerahan naskah akhir ke repositori kampus." },
  ],
  akademik: [
    { name: "Transkrip nilai", instructions: "Unggah transkrip nilai terbaru dari portal akademik." },
    { name: "Rekap pemenuhan SKS", instructions: "Unggah rekap SKS yang telah dikonfirmasi program studi." },
  ],
  kaprodi: [
    { name: "Lembar pengesahan skripsi", instructions: "Unggah lembar pengesahan dengan tanda tangan lengkap." },
    { name: "Persetujuan Ketua Program Studi", instructions: "Unggah bukti persetujuan dari Ketua Program Studi." },
  ],
  keuangan: [
    { name: "Bukti pelunasan UKT", instructions: "Unggah bukti pembayaran UKT dari portal keuangan." },
    { name: "Surat bebas tanggungan keuangan", instructions: "Unggah surat bebas tanggungan dari bagian Keuangan." },
  ],
  laboratorium: [
    { name: "Surat bebas tanggungan laboratorium", instructions: "Unggah surat bebas tanggungan dari pengelola laboratorium." },
    { name: "Bukti pengembalian alat", instructions: "Jika pernah meminjam alat, unggah bukti pengembaliannya." },
  ],
  kemahasiswaan: [
    { name: "Rekap kegiatan mahasiswa", instructions: "Unggah rekap poin kegiatan yang telah diverifikasi." },
    { name: "Bukti pengisian tracer study", instructions: "Unggah bukti pengisian tracer study." },
  ],
};
const demoPrefix = "us05-demo-";
const studentId = `${demoPrefix}student`;
const periodId = `${demoPrefix}period`;
const applicationId = `${demoPrefix}application`;
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==", "base64");

async function main() {
  const connection = process.env.DATABASE_URL;
  if (process.env.NODE_ENV === "production" || !connection) throw new Error("Hanya database development yang dapat diisi.");
  const databaseUrl = new URL(connection);
  const projectRef = process.argv.find((argument) => argument.startsWith("--project-ref="))?.slice("--project-ref=".length);
  const matchesProject = projectRef === "ptmflrqelxjewxsfprzd"
    && databaseUrl.hostname.endsWith(".pooler.supabase.com")
    && decodeURIComponent(databaseUrl.username) === `postgres.${projectRef}`;
  if (!["localhost", "127.0.0.1", "[::1]"].includes(databaseUrl.hostname) && !matchesProject) {
    throw new Error("Seed hanya menerima PostgreSQL lokal atau Supabase development yang disetujui.");
  }
  const { db, close } = connectDatabase(connection);
  try {
    await db.transaction(async (tx) => {
      const existing = await tx.select({ id: yudisiumApplications.id }).from(yudisiumApplications)
        .where(eq(yudisiumApplications.id, applicationId));
      if (existing.length) {
        const [fixturePeriod] = await tx.select({ id: yudisiumPeriods.id }).from(yudisiumPeriods)
          .where(eq(yudisiumPeriods.id, periodId));
        const [fixtureStudent] = await tx.select({ id: users.id }).from(users)
          .where(eq(users.id, studentId));
        const reviewRows = await tx.select({ unit: applicationUnitReviews.unit }).from(applicationUnitReviews)
          .where(eq(applicationUnitReviews.applicationId, applicationId));
        const docs = await tx.select({ unit: applicationDocuments.unit }).from(applicationDocuments)
          .where(eq(applicationDocuments.applicationId, applicationId));
        if (!fixturePeriod || !fixtureStudent || reviewRows.length !== units.length || docs.length !== units.length) {
          throw new Error("ID fixture sudah terpakai sebagian. Tidak ada data existing yang diubah.");
        }
        return;
      }
      const [periodCollision] = await tx.select({ id: yudisiumPeriods.id }).from(yudisiumPeriods).where(eq(yudisiumPeriods.id, periodId));
      const [studentCollision] = await tx.select({ id: users.id }).from(users).where(eq(users.id, studentId));
      if (periodCollision || studentCollision) throw new Error("ID fixture sudah dipakai. Tidak ada data yang ditimpa.");
      const [student] = await tx.insert(users).values({
        id: studentId, name: "Nadia Demo SIYudisium", email: "nadia.us05-demo@example.test",
        emailVerified: true, role: "mahasiswa", nim: "3099990146", studyProgramCode: "IF",
      }).onConflictDoNothing().returning({ id: users.id });
      if (!student) throw new Error("ID atau email fixture sudah dipakai. Tidak ada data yang ditimpa.");
      await tx.insert(yudisiumPeriods).values({
        id: periodId, code: "DEMO-US05", name: "Contoh US-05 · Periode draf",
        isActive: false, requirements: Object.fromEntries(units.map((unit) => [unit, examples[unit]])),
      });
      await tx.insert(yudisiumApplications).values({
        id: applicationId, studentId, periodId,
        submittedAt: new Date(Date.now() - 3.25 * 86_400_000),
        requirementsSnapshot: Object.fromEntries(units.map((unit) => [unit, examples[unit]])),
      });
      const documentRows = units.map((unit, index) => ({
        id: `${demoPrefix}document-${unit}`,
        applicationId,
        unit,
        requirementIndex: 0,
        requirementName: examples[unit]?.[0].name ?? "Persyaratan contoh",
        fileName: unit === "perpustakaan" ? "surat-bebas-pustaka-demo.png" : `berkas-${unit}-demo.png`,
        mimeType: "image/png" as const,
        sizeBytes: png.length,
        uploadedAt: new Date(Date.now() - 3.25 * 86_400_000 + index),
      }));
      await tx.insert(applicationUnitReviews).values(units.map((unit) => ({
        id: `${demoPrefix}review-${unit}`, applicationId, unit, status: "menunggu" as const,
      })));
      await tx.insert(applicationDocuments).values(documentRows);
      await tx.insert(applicationDocumentContents).values(documentRows.map(({ id }) => ({ documentId: id, content: png })));
    });
    const reviewCount = await db.select({ unit: applicationUnitReviews.unit }).from(applicationUnitReviews)
      .where(eq(applicationUnitReviews.applicationId, applicationId));
    console.log(JSON.stringify({ inserted: reviewCount.length === units.length, periodId, applicationId, units: reviewCount.length, requirements: units.reduce((count, unit) => count + (examples[unit]?.length ?? 0), 0), sampleDocument: `${demoPrefix}document-perpustakaan` }));
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  console.error("VERIFIER_FIXTURE_SEED_FAILED", error instanceof Error ? error.message : "");
  process.exitCode = 1;
});
