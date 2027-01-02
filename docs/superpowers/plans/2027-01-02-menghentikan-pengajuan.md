# [US-14] Menghentikan Pengajuan: rencana pengerjaan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin bisa menghentikan dan mengaktifkan lagi pengajuan, satu atau banyak, dan mahasiswa yang macet bisa langsung mengajukan di periode baru.

**Architecture:** Kolom `stopped_at` menentukan apakah pengajuan aktif. Keputusan unit tidak disentuh. Alasan dan pelaku disimpan sebagai peristiwa di `application_verification_events`. Aturan "macet" dan "aktif" ditulis sekali di `application-state.ts`. Batas unik baru dipasang lewat PR kedua karena databasenya dipakai bersama.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Drizzle 0.45 dan PostgreSQL, Zod, Base UI/shadcn, `node:test`.

**Spec:** `docs/superpowers/specs/2027-01-02-menghentikan-pengajuan-design.md`

## Global Constraints

- Mulai setelah US-11 ada di `main`. Branch PR pertama: `feat/us14-hentikan-pengajuan`. PR kedua: `feat/us14-batas-pengajuan-aktif`.
- Commit dan push hanya setelah pemilik repo setuju. Jangan tambahkan atribusi Claude.
- Jangan menjalankan `npm run db:migrate` ke `DATABASE_URL`. Tes memakai PostgreSQL sementara.
- Jangan mengubah halaman auth, onboarding, dan `/auth/link`.
- Kata di layar: "Hentikan pengajuan", "Dihentikan", "Aktifkan lagi", "Tidak Bisa Dilanjutkan". "Ditutup" hanya untuk periode.
- Kapital: Title Case untuk judul dan lencana. Kalimat, label, dan tombol hanya diawali kapital.
- Alasan: 1 sampai 500 karakter setelah `trim()`. Banyak sekaligus: 1 sampai 20 pengajuan.
- Urutan kunci baris: akun mahasiswa, lalu pengajuan.
- Lencana "Dihentikan" netral. Target sentuh 44px, spasi kelipatan 4px, tema terang dan gelap, `prefers-reduced-motion`.
- Baca dokumen `node_modules/next/dist/docs/` dan Context7 sebelum memakai API library yang belum dipakai proyek ini.

**Perintah tes**
- Cepat: `node --import tsx --test tests/backend/<nama>.test.ts`
- Integrasi: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/test-backend-local.ps1`
- Pemeriksaan: `npm run typecheck`, `npm run lint`, `npm run build`

## Review Focus

1. **Jawaban server hilang karena koneksi putus, lalu Admin menekan lagi.** Hasilnya "sudah dihentikan", bukan pesan gagal, dan hanya ada satu peristiwa. (Tugas 2 dan 8)
2. **Satu pengajuan muncul dua kali dalam satu permintaan.** Permintaan ditolak 422 tanpa perubahan. (Tugas 2)
3. **Mahasiswa sedang mengunggah saat Admin mengaktifkan lagi pengajuan lamanya.** Unggahan ditolak dengan penjelasan, dan draf yang sudah tersimpan tidak hilang. (Tugas 4)
4. **Alasan berisi baris baru, tanda `<`, atau kutip.** Tampil apa adanya di aplikasi dan aman di email. (Tugas 2 dan 7)
5. **Periode ditutup lalu dibuka lagi.** Pengajuan yang ditolak tidak lagi dianggap macet dan kembali bisa diperbaiki. (Tugas 4)

## Peta file

| File | Tanggung jawab |
|---|---|
| `src/server/yudisium/application-state.ts` (baru) | Syarat SQL "aktif" dan "macet" |
| `src/server/yudisium/stop-application.ts` (baru) | Menghentikan dan mengaktifkan lagi |
| `src/components/admin/stop-application-dialog.tsx` (baru) | Dialog hentikan, satu dan banyak |
| `src/components/admin/reactivate-application-dialog.tsx` (baru) | Konfirmasi aktifkan lagi |
| `tests/backend/stop-application-cases.ts` (baru) | Semua tes integrasi US-14 |

---

# PR pertama

### Task 1: Migrasi pertama, tipe, dan peristiwa tanpa unit

**Files:**
- Modify: `src/server/db/schema.ts`, `src/lib/admin-applications.ts`, `src/lib/student-applications.ts`, `src/lib/student-home.ts`
- Modify: `src/server/auth/admin-dashboard.ts` (skema `recentActivities`), `src/server/auth/student-applications.ts`, `src/server/yudisium/verification-history.ts`
- Modify: `src/components/admin/application-history-section.tsx`, `application-status.tsx`, `admin-dashboard.tsx`, `src/components/dashboard/student-activity-timeline.tsx`, `verifier-unit-checklist.tsx`
- Create: `drizzle/0014_*.sql` lewat `npm run db:generate`, `tests/backend/stop-application-cases.ts`
- Modify: `tests/backend/auth.test.ts` (panggil kasus baru setelah `studentRevisionCases`), `tests/backend/application-status.test.ts`

**Interfaces — Produces:**
- `yudisiumApplications.stoppedAt: Date | null` (`stopped_at`, timestamptz)
- `APPLICATION_OVERALL_STATUSES` ditambah `"dihentikan"`. Label "Dihentikan", penjelasan "Pengajuan ini tidak lagi diperiksa."
- `APPLICATION_VERIFICATION_EVENT_TYPES` ditambah `"stopped"` ("Dihentikan") dan `"reactivated"` ("Diaktifkan Lagi")
- `APPLICATION_VERIFICATION_ACTOR_ROLES` ditambah `"admin"`
- `AdminApplicationVerificationEvent.unit: VerifierUnit | null`, `.decisionStatus: ApplicationUnitStatus | null`, `StudentApplicationActivity.unit: VerifierUnit | null`
- `deriveApplicationProgress(reviews, stoppedAt: Date | string | null = null)`: `overallStatus` menjadi `"dihentikan"` bila `stoppedAt` terisi. Hitungan unit tetap sama.
- `stopApplicationCases(db, config, client)`

- [ ] **Step 1: Tulis tes gagal di `application-status.test.ts`**

```ts
test("A stopped application keeps its unit decisions", () => {
  const reviews = VERIFIER_UNITS.map((unit) => ({ unit, status: "disetujui" as const }));
  const progress = deriveApplicationProgress(reviews, "2027-01-02T00:00:00.000Z");
  assert.equal(progress.overallStatus, "dihentikan");
  assert.equal(progress.approvedCount, 6);
  assert.equal(deriveApplicationProgress(reviews).overallStatus, "lengkap");
});

test("Filtering history by unit keeps events about the whole application", () => {
  // satu peristiwa akademik, satu perpustakaan, satu "stopped" dengan unit null
  assert.deepEqual(filterVerificationEventsChronologically(events, "akademik").map(({ id }) => id), ["akademik", "stopped"]);
});
```

- [ ] **Step 2: Tulis tes CHECK di `stop-application-cases.ts`**

Buat periode dan pengajuan `us14-check`, lalu sisipkan langsung ke tabel peristiwa. Yang harus ditolak database: `approved` tanpa unit, `approved` tanpa `decisionStatus`, `stopped` dengan unit, `stopped` beralasan `"  "`, `stopped` oleh verifikator, `reactivated` oleh mahasiswa. Yang harus diterima: `stopped` oleh admin, `stopped` oleh mahasiswa, `reactivated` oleh admin. Hapus data di `finally`.

- [ ] **Step 3: Jalankan kedua tes.** Harapan: gagal karena status dan kolom belum ada.

- [ ] **Step 4: Ubah schema dan buat migrasi**

`unit` dan `decision_status` boleh kosong. `application_verification_events_type_status_check` menjadi:

```sql
(event_type IN ('approved','rejected','resubmitted') AND unit IS NOT NULL AND decision_status IS NOT NULL AND (<syarat lama>))
OR (event_type = 'stopped' AND unit IS NULL AND decision_status IS NULL AND actor_role IN ('admin','mahasiswa')
    AND reason IS NOT NULL AND length(btrim(reason)) BETWEEN 1 AND 500)
OR (event_type = 'reactivated' AND unit IS NULL AND decision_status IS NULL AND actor_role = 'admin' AND reason IS NULL)
```

Jalankan `npm run db:generate`. Periksa SQL-nya hanya berisi `ADD COLUMN`, `DROP NOT NULL`, dan penggantian CHECK. `yudisium_applications_student_period_unique` tetap ada.

- [ ] **Step 5: Lengkapi tipe dan semua tampilan peristiwa**

Tanpa unit, nama yang tampil adalah "Pengajuan". Linimasa mahasiswa: `stopped` "Pengajuan dihentikan", `reactivated` "Pengajuan diaktifkan lagi". Judul alasan di riwayat Admin: "Alasan Penghentian". Label pelaku ditambah "Admin". `listVerificationEvents(db, id, unit)` menyertakan peristiwa dengan unit kosong.

- [ ] **Step 6: Jalankan tes cepat, integrasi, dan typecheck.** Harapan: lulus.

- [ ] **Step 7: Commit** `feat(us14): kolom dan riwayat untuk pengajuan dihentikan`

### Task 2: Menghentikan dan mengaktifkan lagi di server

**Files:**
- Create: `src/server/yudisium/application-state.ts`, `src/server/yudisium/stop-application.ts`, `src/app/api/admin/applications/stop/route.ts`, `src/app/api/admin/applications/reactivate/route.ts`
- Modify: `src/server/auth/admin-applications.ts` (factory menerima `config`), `routes.ts`, `http.ts`, `src/lib/admin-applications.ts`
- Modify: `src/server/api/routes/auth-docs.ts`, `docs/backend/api-contract.yaml`
- Test: `tests/backend/stop-application-cases.ts`

**Interfaces — Produces:**

```ts
// application-state.ts
export const isActiveApplication: SQL;      // stopped_at IS NULL
export const stuckApplicationIds: SQL;      // subquery: aktif, belum selesai, ada unit ditolak, periode tidak terbuka

// src/lib/admin-applications.ts
export const STOP_APPLICATIONS_MAX = 20;
export const STOP_REASON_MAX = 500;
export type StopSkipReason = "changed" | "already_stopped" | "not_found";
export interface StopApplicationsResult { stopped: string[]; skipped: { applicationId: string; reason: StopSkipReason }[] }

// stop-application.ts
type Actor = { id: string; name: string; email: string; role: "admin" | "mahasiswa" };
export function recordStop(tx: Transaction, input: { applicationId: string; reason: string; actor: Actor; at: Date }): Promise<void>;
export function stopApplication(db: Database, input: { applicationId: string; expectedUpdatedAt: string; reason: string; actor: Actor }): Promise<"stopped" | StopSkipReason>;
export function reactivateApplication(db: Database, input: { applicationId: string; expectedUpdatedAt: string; actor: Actor }): Promise<void>;
```

- Handler: `stopAdminApplications`, `reactivateAdminApplication`
- Kode error: `APPLICATION_STOPPED` (409, "Pengajuan ini sudah dihentikan Admin."), `APPLICATION_CHANGED` (409, "Pengajuan berubah sejak dibuka. Periksa kondisi terbaru."), `ACTIVE_APPLICATION_EXISTS` (409, "Anda masih punya pengajuan aktif.")
- `AdminApplicationListItem.stoppedAt: string | null`
- `AdminApplicationDetail.stop: { at: string; reason: string; actorName: string; actorRole: "admin" | "mahasiswa" } | null` dan `.otherActive: { id: string; periodName: string } | null`

- [ ] **Step 1: Tulis tes gagal**

```ts
// Hak akses: tanpa sesi 401, mahasiswa 403, verifikator 403, Origin lain 403.
await stop(422, admin, { applications: [target], reason: "   " });
await stop(422, admin, { applications: [target], reason: "x".repeat(501) });
await stop(422, admin, { applications: [], reason });
await stop(422, admin, { applications: [target, target], reason });
await stop(422, admin, { applications: twentyOne, reason });

const reason = "Baris satu\n<b>\"baris dua\"</b>";
assert.deepEqual((await stop(200, admin, { applications: [target, stale, missing], reason })).data, {
  stopped: [target.applicationId],
  skipped: [{ applicationId: stale.applicationId, reason: "changed" }, { applicationId: "us14-missing", reason: "not_found" }],
});
assert.deepEqual((await stop(200, admin, { applications: [target], reason })).data.skipped, [{ applicationId: target.applicationId, reason: "already_stopped" }]);
assert.equal(stopEvents.length, 1);
assert.equal(stopEvents[0].reason, reason);
assert.deepEqual(reviewsAfter, reviewsBefore);      // keputusan unit
assert.deepEqual(documentsAfter, documentsBefore);  // berkas
assert.equal(after.completedAt?.getTime(), before.completedAt?.getTime());
```

Uji juga: dua Admin bersamaan menghasilkan satu `stopped` dan satu `already_stopped`. Setelah aktifkan lagi, `overallStatus` dan hitungan unit sama seperti sebelum dihentikan. Aktifkan lagi dengan `expectedUpdatedAt` lama memberi `APPLICATION_CHANGED`, dan dengan pengajuan aktif lain memberi `ACTIVE_APPLICATION_EXISTS`. Pemilik dan Admin tetap bisa membuka berkasnya.

- [ ] **Step 2: Jalankan tes integrasi.** Harapan: gagal karena handler belum ada.

- [ ] **Step 3: Implementasikan**

Periksa `already_stopped` sebelum membandingkan waktu, supaya percobaan ulang tidak dianggap berubah. `updatedAt` baru memakai `Math.max(Date.now(), lama + 1)` seperti di `admin-users.ts`. Tiap pengajuan punya transaksi sendiri dan diproses berurutan. Pelaku diambil dari sesi. Pesan Admin untuk `ACTIVE_APPLICATION_EXISTS`: "Mahasiswa sudah punya pengajuan aktif di {periode}."

- [ ] **Step 4: Lengkapi route tipis, dokumentasi OpenAPI, dan kontrak. Jalankan lagi.** Harapan: lulus, termasuk `assertContract`.

- [ ] **Step 5: Commit** `feat(us14): hentikan dan aktifkan lagi pengajuan di server`

### Task 3: Verifikator tidak bisa memproses pengajuan yang dihentikan

**Files:**
- Modify: `src/server/auth/verifier-applications.ts`, `src/server/auth/yudisium-requirements.ts`, `src/server/yudisium/verification-history.ts`
- Modify: `verifier-unit-checklist.tsx`, `verifier-decision-dialog.tsx`, kontrak API
- Test: `tests/backend/stop-application-cases.ts`

**Interfaces — Consumes:** `isActiveApplication`, `stopApplication`. **Produces:** `capabilities.lockReason: "completed" | "stopped" | null`

- [ ] **Step 1: Tulis tes gagal**

```ts
assert.ok(!queue.items.some(({ applicationId }) => applicationId === stoppedId));
assert.equal(queue.summary.total, totalBefore - 1);
assert.equal(detail.capabilities.lockReason, "stopped");
assert.equal(detail.capabilities.canApprove || detail.capabilities.canReject, false);
assert.equal((await decide(409, library, stoppedId, "disetujui")).error.code, "APPLICATION_STOPPED");
assert.equal((await mark(409, library, stoppedId, 0, "disetujui")).error.code, "APPLICATION_STOPPED");
assert.equal((await resend(409, owner, { applicationId: stoppedId, unit: "perpustakaan" })).error.code, "APPLICATION_STOPPED");
```

Tes bersamaan: jalankan keputusan dan penghentian dengan `Promise.all`. Hasil yang sah hanya dua: keputusan tersimpan dan penghentian dilewati `changed`, atau penghentian tersimpan dan keputusan mendapat `APPLICATION_STOPPED`.

- [ ] **Step 2: Jalankan, pastikan gagal.**

- [ ] **Step 3: Implementasikan**

Saring antrean, ringkasan, dan daftar `verifierYudisiumRequirements`. Pemeriksaan di tiga penulisan dilakukan setelah baris pengajuan terkunci. `stopped` didahulukan dari `completed`. Di layar: lencana "Dihentikan" dan kalimat "Pengajuan ini dihentikan Admin.", tanpa tombol keputusan. Ubah lima pemeriksaan `=== "completed"` di checklist yang berarti "terkunci" menjadi `lockReason !== null`. Yang menampilkan "Selesai · 6/6 unit" tetap khusus `completed`.

- [ ] **Step 4: Jalankan tes integrasi dan typecheck.** Harapan: lulus.

- [ ] **Step 5: Commit** `feat(us14): keluarkan pengajuan dihentikan dari antrean verifikator`

### Task 4: Satu pengajuan aktif dan penghentian otomatis

**Files:**
- Modify: `src/server/yudisium/student-submission.ts`, `submission.ts`, `src/lib/student-applications.ts`, kontrak API
- Test: `tests/backend/stop-application-cases.ts`, `tests/backend/student-application.test.ts`

**Interfaces — Consumes:** `recordStop`, `stuckApplicationIds`. **Produces:**
- `StudentSubmittedApplication.stoppedAt: string | null`, `.stopReason: string | null`
- `blocksNewApplication(application): boolean` di `src/lib/student-applications.ts`: aktif dan bukan (`overallStatus === "ditolak" && !canRevise`)
- `resolveActiveApplication(tx, { studentId, periodId, periodName, at })` di `stop-application.ts`: dipakai kedua fungsi pengiriman

- [ ] **Step 1: Tulis tes gagal**

| Pengajuan lama | Kirim di periode lain | Simpan draf di periode lain |
|---|---|---|
| Menunggu, periode berakhir | 409 `ACTIVE_APPLICATION_EXISTS` | 409 |
| 6/6 | 409 | 409 |
| Ditolak, periode terbuka | 409 | 409 |
| Ditolak, periode berakhir | 201, yang lama berhenti | 200 |
| Dihentikan | 201 | 200 |

```ts
assert.equal(autoStop.actorRole, "mahasiswa");
assert.equal(autoStop.reason, "Dilanjutkan di Periode Baru QA");
// Kirim tanpa berkas wajib: 422, dan pengajuan lama tetap aktif tanpa peristiwa baru.
assert.equal((await row(oldId)).stoppedAt, null);
// Dua pengiriman bersamaan ke dua periode berbeda: tepat satu 201 dan satu 409.
assert.deepEqual(statuses.sort(), [201, 409]);
// Periode lama dibuka lagi sebelum mengirim: pengajuan ditolak dianggap bisa diperbaiki, jadi 409.
// Aktifkan lagi saat mahasiswa punya draf di periode baru: draf lama tetap ada, unggahan berikutnya 409.
```

Tes murni `blocksNewApplication` untuk lima baris yang sama. Pengajuan yang dihentikan punya `canRevise === false`, dan `countPendingRevisions` tidak menghitungnya.

- [ ] **Step 2: Jalankan, pastikan gagal.**

- [ ] **Step 3: Implementasikan**

Di kedua pengiriman, kunci akun mahasiswa diubah dari `share` ke `update`. Penghentian otomatis terjadi setelah berkas lolos validasi dan sebelum pengajuan baru disimpan. Ganti target `onConflictDoNothing` menjadi tanpa target, supaya kode ini berjalan dengan batas lama dan baru. Pengajuan aktif di periode yang sama tetap memberi `YUDISIUM_APPLICATION_EXISTS`. `alreadySubmitted` tetap memakai semua pengajuan sampai Task 11.

- [ ] **Step 4: Jalankan semua tes backend.** Harapan: lulus. Tes lama yang membuat dua pengajuan untuk satu mahasiswa diperbaiki datanya, bukan aturannya.

- [ ] **Step 5: Commit** `feat(us14): satu pengajuan aktif dan penghentian otomatis`

### Task 5: Daftar dan hitungan Admin

**Files:**
- Modify: `src/server/auth/admin-applications.ts`, `admin-dashboard.ts`, `src/lib/admin-applications.ts`, kontrak API
- Test: `tests/backend/admin-dashboard-cases.ts`, `stop-application-cases.ts`

**Interfaces — Produces:**
- `ADMIN_APPLICATION_STATUS_FILTERS = [...APPLICATION_OVERALL_STATUSES, "macet"] as const`
- Dashboard: `statistics.dihentikan: number`, `stuckApplications: number` (semua periode)

- [ ] **Step 1: Tulis tes gagal**

Satu set data berisi menunggu, ditolak terbuka, macet, 6/6, dihentikan saat ditolak, dan dihentikan saat 6/6. Untuk setiap baris, `overallStatus` dari daftar, filter `status`, dan `deriveApplicationProgress` harus sama. Jumlah per filter harus sama dengan `statistics`.

```ts
assert.deepEqual((await list("status=macet")).applications.map(({ id }) => id), ["us14-macet"]);
assert.equal(dashboard.stuckApplications, 1);
assert.equal(statistics.total, statistics.menunggu + statistics.ditolak + statistics.lengkap);
```

Di `admin-dashboard-cases.ts`, tambah satu pengajuan dihentikan dengan keputusan unit. `unitQueues`, `total`, dan `unattendedApplications` tidak berubah, `dihentikan` menjadi 1, dan peristiwanya tampil di aktivitas.

- [ ] **Step 2: Jalankan, pastikan gagal.**

- [ ] **Step 3: Implementasikan**

Di dashboard, pisahkan pengajuan aktif dari semua pengajuan periode: statistik dan antrean memakai yang aktif, aktivitas memakai semuanya. Urutan status di daftar: menunggu, ditolak, lengkap, dihentikan.

- [ ] **Step 4: Jalankan tes integrasi.** Harapan: lulus.

- [ ] **Step 5: Commit** `feat(us14): filter dan hitungan pengajuan dihentikan`

### Task 6: Tampilan mahasiswa

**Files:**
- Modify: `src/lib/student-home.ts`, `student-home.tsx`, `student-application-workspace.tsx`, `student-revision-workspace.tsx`
- Test: `tests/backend/student-home.test.ts`

**Interfaces — Consumes:** `stoppedAt`, `stopReason`, `blocksNewApplication`. **Produces:**
- Langkah baru `{ kind: "dihentikan"; application; upcoming: StudentUpcomingPeriod | null }`
- Langkah `mulai`, `lanjutkan`, `kirim` ditambah `previous: StudentSubmittedApplication | null`, yaitu pengajuan macet, atau pengajuan terakhir bila dihentikan

- [ ] **Step 1: Tulis tes gagal**

```ts
assert.equal(kind({ applications: [stopped("a")] }), "dihentikan");
assert.equal(kind({ openPeriods: [period("baru")], applications: [stopped("a")] }), "mulai");
assert.equal(kind({ openPeriods: [period("baru")], applications: [stopped("a"), application("b", "menunggu")] }), "menunggu");
const step = studentNextStep(overview({ openPeriods: [period("baru")], applications: [application("a", "campur", false)] }));
assert.equal("previous" in step && step.previous?.id, "a");
assert.equal(studentStages({ kind: "dihentikan", application: stopped("a"), upcoming: null }), null);
```

- [ ] **Step 2: Jalankan, pastikan gagal.** `node --import tsx --test tests/backend/student-home.test.ts`

- [ ] **Step 3: Implementasikan dengan teks ini**

| Tempat | Teks |
|---|---|
| Langkah `dihentikan` | Judul "Pengajuan Dihentikan". Isi "Tombol untuk mengajukan akan muncul di sini saat periode berikutnya dibuka." Alasan ditampilkan di catatan "Alasan dari Admin" |
| `previous` dihentikan Admin | Catatan "Pengajuan Anda di {periode} dihentikan" berisi alasan |
| `previous` macet | Catatan "Pengajuan Anda di {periode} akan dihentikan saat pengajuan baru dikirim" |
| Dialog kirim, bila macet | "Pengajuan Anda di {periode} akan dihentikan dan persetujuan unitnya tidak ikut pindah." |
| Formulir, bila terhalang | Judul "Anda Masih Punya Pengajuan Aktif". Isi "Pengajuan baru bisa dibuat setelah pengajuan di {periode} selesai diproses. Hubungi Admin SIYudisium bila pengajuan itu tidak ingin dilanjutkan." Tautan "Lihat pengajuan" ke kartunya |

Halaman Perbaikan mengecualikan `stoppedAt`. Kartu pengajuan yang dihentikan menampilkan alasan dan tetap memuat berkasnya.

- [ ] **Step 4: Jalankan tes, typecheck, dan lint.** Harapan: lulus.

- [ ] **Step 5: Commit** `feat(us14): jelaskan pengajuan dihentikan ke mahasiswa`

### Task 7: Email

**Files:**
- Modify: `src/server/auth/email-delivery.ts`, `src/server/yudisium/result-email.ts`, `src/server/auth/admin-applications.ts`, `routes.ts`
- Test: `tests/backend/result-email.test.ts`, `stop-application-cases.ts`

**Interfaces — Produces:**
- `VerificationResult` ditambah `{ kind: "stopped"; reason; periodName; url }` dan `{ kind: "reactivated"; periodName; url }`
- `scheduleStatusEmails(db, delivery, origin, requestId, kind: "stopped" | "reactivated", items: { applicationId: string; reason: string | null }[])`

- [ ] **Step 1: Tulis tes gagal**

Subjek `stopped`: "Pengajuan yudisium Anda dihentikan". Subjek `reactivated`: "Pengajuan yudisium Anda diaktifkan lagi". Alasan dengan `<b>` dan kutip aman di HTML, dan baris barunya tetap ada di versi teks.

Integrasi dengan pengirim palsu: dua dihentikan dan satu dilewati menghasilkan dua email. Pengirim yang gagal pada email pertama tetap mengirim yang kedua, dan keduanya tetap dihentikan. Penghentian otomatis tidak mengirim email. Domain `.test` dan akun nonaktif dilewati, sama seperti email yang ada.

- [ ] **Step 2: Jalankan, pastikan gagal.**

- [ ] **Step 3: Implementasikan.** Satu tugas `schedule` mengirim berurutan, dengan `try/catch` per email dan `audit("RESULT_EMAIL_DELIVERY_FAILED", …)`.

- [ ] **Step 4: Jalankan tes.** Harapan: lulus.

- [ ] **Step 5: Commit** `feat(us14): kabari mahasiswa lewat email`

### Task 8: Hentikan dan aktifkan lagi dari detail Admin

**Files:**
- Create: `stop-application-dialog.tsx`, `reactivate-application-dialog.tsx`
- Modify: `application-detail-dialog.tsx`, `applications-table.tsx`

**Interfaces — Consumes:** endpoint Task 2, `detail.stop`, `detail.otherActive`. **Produces:**

```ts
export type StopTarget = Pick<AdminApplicationListItem, "id" | "studentName" | "periodName" | "approvedCount" | "totalUnits" | "updatedAt">;
export function StopApplicationDialog(props: {
  targets: StopTarget[]; trigger: HTMLElement | null;
  onClose: () => void; onDone: (result: StopApplicationsResult) => void;
  onRefresh: () => Promise<StopTarget[]>; onAccessLost: () => Promise<void>;
}): React.ReactNode;
```

- [ ] **Step 1: Bangun dialog sesuai sketsa di spec**

Empat alasan dengan radio asli, tanpa pilihan awal. Teks yang dikirim: "Atas permintaan mahasiswa", "Salah memilih periode", "Perbaikan tidak dikirim sampai periode berakhir", atau isi "Lainnya". Baris terakhir daftar akibat: "{nama} bisa membuat pengajuan baru di periode lain". Tanpa pilihan, pesannya "Pilih alasannya dulu." dan fokus ke radio pertama. Untuk "Lainnya" kosong: "Tulis alasannya dulu."

- [ ] **Step 2: Tangani hasil**

| Hasil | Yang terjadi |
|---|---|
| `stopped` atau `already_stopped` | Dialog tertutup, detail dan daftar dimuat ulang, toast "Pengajuan {nama} dihentikan" |
| `changed` | Muat data terbaru, alasan tetap terpilih, pesan "Pengajuan berubah sejak dibuka. Periksa kondisi terbaru, lalu tekan lagi." |
| Koneksi putus | "Hasilnya belum bisa dipastikan. Tekan lagi untuk memeriksa." |
| 401 atau 403 | `onAccessLost` |

- [ ] **Step 3: Tambahkan ke detail**

Tombol bergaris "Hentikan pengajuan" di akhir isi. Setelah dihentikan, bagian atas memuat pelaku, waktu, dan alasan, lalu tombol "Aktifkan lagi". Bila `otherActive` ada, tombol nonaktif dengan kalimat yang selalu terlihat, bukan hanya tooltip.

- [ ] **Step 4: Periksa di browser dengan database sementara**

Alur: hentikan, batal, alasan kosong, "Lainnya", data berubah, koneksi putus lalu coba lagi, aktifkan lagi, tombol nonaktif. Ulangi dengan keyboard saja, lebar 360px dan 1280px, tema terang dan gelap. Harapan: fokus kembali ke tombol asal, tidak ada geser mendatar, tidak ada error konsol.

- [ ] **Step 5: Typecheck, lint, commit** `feat(us14): hentikan dan aktifkan lagi dari detail pengajuan`

### Task 9: Banyak sekaligus dan Beranda Admin

**Files:**
- Modify: `applications-table.tsx`, `stop-application-dialog.tsx`, `application-status.tsx`, `admin-dashboard.tsx`

**Interfaces — Consumes:** `StopApplicationDialog`, `ADMIN_APPLICATION_STATUS_FILTERS`, `stuckApplications`, `statistics.dihentikan`

- [ ] **Step 1: Filter dan pilihan**

Filter menambah "Dihentikan" dan "Tidak Bisa Dilanjutkan" ("Ada berkas ditolak dan periodenya sudah berakhir."). `?status=macet` dari URL diterima. Kotak centang hanya ada pada filter itu, di tabel dan kartu, dengan "Pilih semua di halaman ini". Label tiap kotak: "Pilih {nama}". Pilihan dikosongkan saat filter, pencarian, urutan, atau halaman berubah.

- [ ] **Step 2: Dialog dan hasil**

Judul "Hentikan {n} Pengajuan?" dengan daftar nama dan periode. Toast: "{n} pengajuan dihentikan." ditambah "{m} dilewati karena datanya berubah." bila ada. Yang dilewati karena `changed` tetap tercentang bila masih ada di daftar. Halaman yang menjadi kosong pindah ke halaman terakhir yang ada isinya.

- [ ] **Step 3: Beranda Admin**

Baris "{n} pengajuan tidak bisa dilanjutkan" dengan tautan "Lihat" ke `?status=macet` tanpa `periodId`. Tidak tampil bila nol. Keterangan Total Pengajuan ditambah "· {n} dihentikan" bila lebih dari nol.

- [ ] **Step 4: Periksa di browser**

Data: 23 pengajuan macet. Hentikan satu halaman dengan dua yang diubah dari sesi lain. Harapan: "18 pengajuan dihentikan. 2 dilewati karena datanya berubah.", tersisa 5. Periksa ponsel, keyboard, dan kedua tema.

- [ ] **Step 5: Typecheck, lint, commit** `feat(us14): hentikan banyak pengajuan sekaligus`

### Task 10: Dokumen dan pemeriksaan akhir PR pertama

**Files:** `docs/SPRINT_PLAN.md` (US-14 dan QA-04), `docs/backend/rbac-matrix.md`, `docs/PROJECT_MAP.md`, `.claude/rules/backend.md`, `.claude/rules/frontend.md`

- [ ] **Step 1: Perbarui dokumen.** Kriteria US-14 memakai kata "Dihentikan", ditambah penghentian otomatis, aktifkan lagi, dan banyak sekaligus. RBAC: hanya Admin yang menghentikan dan mengaktifkan lagi.
- [ ] **Step 2: Jalankan semua tes backend, typecheck, lint, dan build.** Harapan: semua lulus.
- [ ] **Step 3: Uji alur penuh di browser.** Mahasiswa mengirim, unit menolak, periode berakhir, mahasiswa mengirim di periode baru, Admin melihat riwayat kedua pengajuan.
- [ ] **Step 4: Minta izin untuk commit terakhir, push, dan membuka PR** `feat(us14): hentikan dan aktifkan lagi pengajuan`
- [ ] **Step 5: Minta izin terpisah untuk menjalankan migrasi pertama di database bersama.** Dijalankan sebelum PR di-merge, karena kode baru membaca `stopped_at`. Migrasi ini aman untuk kode lama.

---

# PR kedua

Mulai hanya bila PR pertama sudah ada di `main`, semua branch aktif sudah diperbarui, dan K2 dijawab atau pemilik repo setuju memakai usulan "boleh".

### Task 11: Batas satu pengajuan aktif di database

**Files:**
- Modify: `src/server/db/schema.ts`, `src/server/yudisium/student-submission.ts`, `stop-application-dialog.tsx`, `.claude/rules/backend.md`
- Create: `drizzle/0015_*.sql` (nomor mengikuti US-16 dan US-18)
- Test: `tests/backend/stop-application-cases.ts`

**Interfaces — Produces:** indeks unik `yudisium_applications_active_student_unique` pada `student_id` dengan `WHERE stopped_at IS NULL`. Batas `yudisium_applications_student_period_unique` dihapus.

- [ ] **Step 1: Tulis tes gagal**

```ts
await assert.rejects(insertApplication({ studentId, periodId: "us14-lain" }));  // sudah ada yang aktif
await submit(201, owner, samePeriodId);                                           // setelah yang lama dihentikan
assert.equal(overview.openPeriods[0].alreadySubmitted, false);
```

- [ ] **Step 2: Jalankan, pastikan gagal.**
- [ ] **Step 3: Ubah schema, jalankan `npm run db:generate`.** `alreadySubmitted` dihitung dari pengajuan aktif. `closedDrafts` tetap memakai semua pengajuan. Hapus "di periode lain" dari dialog hentikan.
- [ ] **Step 4: Jalankan semua tes, typecheck, lint, dan build.** Harapan: lulus.
- [ ] **Step 5: Minta izin membaca database bersama** untuk menghitung mahasiswa dengan lebih dari satu pengajuan aktif. Hasilnya harus nol. Bila tidak, Admin menghentikan salah satunya lewat aplikasi.
- [ ] **Step 6: Minta izin menjalankan migrasi, lalu commit, push, dan PR** `feat(us14): batasi satu pengajuan aktif per mahasiswa`

**Bila K2 dijawab "tidak boleh":** `alreadySubmitted` tetap memakai semua pengajuan, pengiriman di periode yang sama tetap memberi `YUDISIUM_APPLICATION_EXISTS`, dan batas lama tidak dihapus. Hanya indeks baru yang ditambahkan.
