import type { PeriodRequirements } from "../../src/lib/yudisium-requirements";
import { eq } from "drizzle-orm";
import type { Database } from "../../src/server/db";
import { yudisiumPeriods } from "../../src/server/db/schema";

function requirement(name: string, instructions: string) {
  return { name, instructions };
}

export const requirementsFixtures = [
  {
    id: "qa-130-requirements-locked",
    code: "QA-130-TERKUNCI",
    name: "Contoh · Periode terkunci",
    requirements: {
      akademik: [
        requirement("Transkrip nilai", "Siapkan transkrip terbaru dari portal akademik."),
        requirement("Bukti kelulusan skripsi", "Siapkan surat keterangan lulus skripsi dari program studi."),
        requirement("Bukti kelulusan tes bahasa Inggris", "Siapkan sertifikat hasil tes bahasa Inggris yang masih berlaku."),
      ],
    } satisfies PeriodRequirements,
  },
  {
    id: "qa-130-requirements-draft",
    code: "QA-130-DRAF",
    name: "Contoh · Periode draf",
    requirements: {
      akademik: [requirement("Bukti pemenuhan jumlah SKS", "Siapkan rekap SKS yang telah dikonfirmasi bagian Akademik.")],
      kaprodi: [
        requirement("Lembar pengesahan skripsi", "Siapkan lembar pengesahan dengan tanda tangan lengkap."),
        requirement("Bukti penyelesaian revisi skripsi", "Siapkan bukti persetujuan revisi dari penguji."),
        requirement("Persetujuan Ketua Program Studi", "Siapkan bukti persetujuan yudisium dari Ketua Program Studi."),
        requirement("Bukti penyelesaian publikasi ilmiah", "Jika tersedia, lampirkan bukti publikasi atau surat penerimaan naskah."),
      ],
      perpustakaan: [
        requirement("Surat bebas pinjam perpustakaan", "Minta surat bebas pinjam setelah mengembalikan seluruh koleksi."),
        requirement("Bukti unggah skripsi ke repository", "Siapkan bukti unggah naskah akhir yang sudah diterima repository."),
        requirement("Bukti penyelesaian denda perpustakaan", "Jika memiliki denda, siapkan bukti pelunasannya."),
      ],
      keuangan: [
        requirement("Bukti pelunasan UKT", "Siapkan bukti pembayaran UKT dari portal keuangan."),
        requirement("Surat bebas tanggungan keuangan", "Minta surat bebas tanggungan kepada bagian Keuangan."),
        requirement("Bukti pelunasan biaya pendidikan lainnya", "Jika ada tagihan pendidikan lain, siapkan bukti pelunasannya."),
      ],
      laboratorium: [
        requirement("Surat bebas tanggungan laboratorium", "Minta surat bebas tanggungan kepada pengelola laboratorium."),
        requirement("Bukti pengembalian alat laboratorium", "Jika pernah meminjam alat, siapkan bukti pengembalian."),
        requirement("Bukti penyelesaian administrasi praktikum", "Jika masih ada administrasi praktikum, selesaikan dengan pengelola laboratorium."),
      ],
      kemahasiswaan: [
        requirement("Bukti pemenuhan poin kegiatan mahasiswa", "Siapkan rekap poin kegiatan yang telah diverifikasi."),
        requirement("Bukti pengisian tracer study", "Jika sudah mengisi tracer study, lampirkan bukti pengisian."),
        requirement("Surat bebas tanggungan kemahasiswaan", "Minta surat bebas tanggungan dari bagian Kemahasiswaan."),
        requirement("Bukti penyelesaian administrasi organisasi", "Jika pernah menjadi pengurus, siapkan konfirmasi penyelesaian administrasi organisasi."),
      ],
    } satisfies PeriodRequirements,
  },
] as const;

export function seedYudisiumRequirementFixtures(db: Database) {
  const target = new URL(process.env.YUDISIUM_TEST_DATABASE_URL ?? "https://invalid.test");
  if (process.env.NODE_ENV === "production" || !["postgres:", "postgresql:"].includes(target.protocol)
    || !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) || target.pathname !== "/yudisium_test") {
    throw new Error("Gunakan database PostgreSQL terisolasi yudisium_test untuk fixture.");
  }
  return insertRequirementExamples(db);
}

export function insertRequirementExamples(db: Database) {
  const now = Date.now();
  const day = 86_400_000;
  const [locked, draft] = requirementsFixtures;
  const schedule = { startsAt: new Date(now + day), endsAt: new Date(now + 2 * day) };
  return db.transaction(async (tx) => {
    const inserted = await tx.insert(yudisiumPeriods).values([
      { ...locked, ...schedule },
      { ...draft, ...schedule },
    ]).onConflictDoNothing().returning({ id: yudisiumPeriods.id, requirements: yudisiumPeriods.requirements });
    if (inserted.some(({ id }) => id === locked.id)) {
      await tx.update(yudisiumPeriods).set({ startsAt: new Date(now - 2 * day), endsAt: new Date(now - day) })
        .where(eq(yudisiumPeriods.id, locked.id));
    }
    return inserted;
  });
}
