---
paths:
  - "src/server/**"
  - "src/app/api/**"
  - "src/lib/**"
  - "drizzle/**"
  - "scripts/**"
  - "tests/**"
---

# Backend

## Alur request

`app/api/.../route.ts` → `runtime.ts` (membuat koneksi DB dan service sekali) → `routes.ts` (merakit handler) → `endpoint(...)` di `http.ts` → handler → Drizzle atau `server/yudisium/*`.

- `createAuthRoutes`: login, daftar, OTP, reset password, Google, `me`, profil.
- `createAuthMetaRoutes`: semua fitur lain, digabung dari factory berikut di `src/server/auth/`:

| File | URL |
|---|---|
| `account-settings.ts` | `/api/account`, `/avatar`, `/password` (semua peran, akun sendiri), `/api/users/[userId]/avatar` (foto pengguna lain) |
| `admin-users.ts` | `/api/admin/users`, `/create`, `/detail` |
| `admin-applications.ts` | `/api/admin/applications`, `/detail`, `/history`, `/stop`, `/reactivate` |
| `admin-dashboard.ts` | `/api/admin/dashboard` |
| `yudisium-periods.ts` | `/api/admin/yudisium-periods`, `/api/students/yudisium-availability` |
| `yudisium-requirements.ts` | `/api/admin/yudisium-requirements`, `/api/students/yudisium-requirements`, `/api/verifiers/yudisium-requirements`, `/detail` |
| `student-applications.ts` | `/api/students/me/application`, `/api/students/me/drafts`, `/api/students/me/revisions`, `/api/documents/[documentId]` |
| `verifier-applications.ts` | `/api/verifiers/applications`, `/detail`, `/decision`, `/requirements/review` |

## Pola handler

- Bungkus dengan `endpoint()`. Cek akses dengan `requireSession(auth, headers, role)`.
- Mutasi JSON memakai `readInput(request, config.origin, schema)`: memeriksa Origin, Content-Type, batas 8 KB, dan Zod.
- Balas dengan `ok(data)` → `{ data }`. Gagal: `throw new HttpError("KODE")`. Kode baru didaftarkan di `errors` pada `http.ts`. Error lain menjadi 503.
- Bentuk error validasi: `fields` (array), atau `fieldErrors` (objek) bila `fieldErrorMap` aktif, seperti pada handler verifikator.
- Scope unit dan Program Studi diambil dari sesi/DB, bukan dari input client.

## Menambah endpoint

1. Handler di factory terkait (daftarkan di `routes.ts` bila factory baru).
2. `route.ts` tipis di `src/app/api`.
3. `src/server/api/routes/auth-docs.ts` dan `docs/backend/api-contract.yaml`.
4. Kasus uji di `tests/backend/*-cases.ts`. Respons diperiksa terhadap kontrak OpenAPI.

## Data dan aturan yang mudah terlewat

- `yudisium_applications.requirementsSnapshot` menyalin persyaratan periode saat pengajuan dikirim. Pakai snapshot, bukan persyaratan periode terkini. Item dirujuk lewat `requirementIndex`.
- `application_unit_reviews`: keputusan unit. `application_requirement_reviews`: penilaian per item, tidak otomatis mengubah keputusan unit.
- Keputusan harus lewat `recordVerifierDecision` (`verification-history.ts`). Setuju butuh semua item disetujui, tolak butuh minimal satu item ditolak dan alasan. Pengajuan yang selesai terkunci.
- Pengajuan aktif berarti `stoppedAt` kosong, termasuk yang sudah 6/6. Syarat SQL "aktif" dan "macet" hanya ada di `application-state.ts`. Query baru yang menghitung, mengantrekan, atau mengubah pengajuan harus menyaring yang dihentikan.
- Hentikan dan aktifkan lagi lewat `stop-application.ts`. Urutan kunci selalu akun mahasiswa, lalu pengajuan. Pengiriman baru menghentikan pengajuan yang macet dalam transaksi yang sama.
- Peristiwa `stopped` dan `reactivated` tidak punya unit dan status. Alasan dan pelaku penghentian dibaca dari peristiwa terakhir.
- Email hasil pemeriksaan: `scheduleResultEmail` (`src/server/yudisium/result-email.ts`), dijadwalkan dengan `after()` setelah transaksi. Hanya untuk penolakan unit dan persetujuan keenam. Email penghentian dan pengaktifan lagi oleh Admin: `scheduleStatusEmails`. Domain cadangan seperti `.test` dilewati.
- `application_verification_events` append-only: tambah baris, jangan ubah.
- Status keseluruhan dihitung `deriveApplicationProgress` di `src/lib/admin-applications.ts`.
- Isi berkas dan foto profil ada di bucket privat Supabase, lewat `src/server/storage`. Database hanya menyimpan metadata. Kunci: `berkas/{id}` dan `foto-profil/{userId}/{waktu}`. PDF/JPG/PNG, maksimal 2 MB.
- Browser tidak pernah mengakses bucket. Handler memeriksa izin dulu, lalu membaca berkas dengan kunci server.
- Unggah ke bucket sebelum transaksi. Bila transaksi gagal, atau setelah berkas tidak dipakai lagi, panggil `discardFiles`.
- `application_document_contents` dan kolom `content`/`avatar` hanya salinan lama, dibaca bila objek tidak ada di bucket.
- Tes memakai `tests/backend/memory-store.ts`, bukan bucket asli.
- Berkas yang belum dikirim ada di `application_draft_documents`. Pengiriman memindahkannya ke `application_documents`.
- Periode terbuka ditentukan `isYudisiumPeriodOpen` (waktu database), bukan `isActive` saja.
- Berkas ditolak diganti lewat draf yang sama, lalu `POST /api/students/me/revisions` memanggil `recordStudentResubmission` per unit. Pengganti menjadi `version` baru. Berkas lama tetap ada dengan `supersededAt`, `rejectionReason`, dan `rejectedAt`.
- Pembaca `application_documents` harus menyaring `isNull(supersededAt)`, kecuali memang menampilkan riwayat versi.
- Penilaian item baru boleh terlihat Mahasiswa setelah unitnya berstatus ditolak: pakai `listRejectedRequirements`.
- `src/server` memakai import relatif, tanpa `@/`.
