# Peta proyek SIYudisium UISI

Aplikasi pengajuan dan verifikasi yudisium. Satu aplikasi Next.js 16 (App Router, React 19, TypeScript) berisi frontend dan API. PostgreSQL lewat Drizzle, autentikasi Better Auth, UI Tailwind 4 + shadcn/Base UI. Teks UI dan pesan error berbahasa Indonesia.

## Lokasi kode

| Lokasi | Isi |
|---|---|
| `src/app/api/**/route.ts` | Pembungkus tipis, umumnya hanya memanggil `runAuthRoute` / `runAuthMetaRoute` |
| `src/server/auth/` | Semua handler API (bukan hanya auth), sesi, RBAC, helper HTTP |
| `src/server/yudisium/` | Transaksi domain: kirim pengajuan, keputusan, hentikan pengajuan, riwayat, status periode |
| `src/server/db/schema.ts` | Seluruh tabel. Migrasi di `drizzle/` |
| `src/server/storage/` | Isi berkas dan foto profil di bucket privat Supabase. Perlu `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_STORAGE_BUCKET` di `.env.local` |
| `src/server/api/` | Dokumentasi OpenAPI/Scalar (`/api/docs`), bukan handler bisnis |
| `src/lib/` | Tipe, konstanta, dan fungsi murni yang dipakai client dan server |
| `src/app/dashboard/{admin,mahasiswa,verifikator/[unit]}` | Halaman per role, isinya di `src/components/{admin,dashboard}` |
| `src/components/ui`, `animate-ui` | Komponen dasar |
| `tests/backend/` | `node:test`. `auth.test.ts` menjalankan semua `*-cases.ts` |

Detail pola kode: `.claude/rules/backend.md` dan `.claude/rules/frontend.md`.

## Domain

- Role: `mahasiswa`, `verifikator`, `admin`. Verifikator punya satu dari 6 unit: perpustakaan, akademik, kaprodi, keuangan, laboratorium, kemahasiswaan. Kaprodi juga dibatasi Program Studi.
- Alur: Admin membuat periode dan persyaratan → Mahasiswa mengirim berkas (satu pengajuan per periode) → tiap unit menilai per persyaratan, lalu memutuskan → 6/6 `disetujui` mengisi `completedAt`.
- Status unit: `menunggu`, `disetujui`, `ditolak`.
- Pengajuan bisa dihentikan (`stoppedAt`) dan diaktifkan lagi oleh Admin. Mahasiswa hanya punya satu pengajuan aktif. "Macet" (di UI: Tidak Bisa Dilanjutkan) berarti ada unit yang menolak dan periodenya tidak dibuka lagi.

## Perintah

- `npm run dev`, `npm run typecheck`, `npm run lint`, `npm run build`
- Tes tanpa database: `node --import tsx --test tests/backend/policy.test.ts` (juga `application-status`, `student-application`, `admin-dashboard`)
- Tes integrasi di Windows (PostgreSQL sementara): `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/test-backend-local.ps1`
- Salin berkas lama dari database ke bucket: `npm run files:migrate` (laporan saja), tambah `-- --apply` untuk menyalin
- Migrasi: `npm run db:generate`, lalu `npm run db:migrate -- --apply`. Periksa target `DATABASE_URL` dulu karena bisa menunjuk ke Supabase bersama.

## Mencari kode dengan hemat

1. Mulai dari peta ini dan rules backend/frontend.
2. Untuk dampak perubahan, bila `graphify-out/graph.json` ada: `graphify affected "namaFungsi"` atau `graphify explain "namaFungsi"`. Kueri kalimat bebas cenderung berisik.
3. Cari simbol dengan Grep, lalu baca rentang baris yang perlu saja. Hasil `grep` lewat Bash bisa salah bila hook rtk aktif.
4. Setelah mengubah struktur kode: `graphify update .` (tanpa LLM).

Jangan baca utuh kecuali perlu: `public/template_dashboard/`, `drizzle/meta/`, lockfile, `docs/backend/implementation.md` (39 KB), `src/server/api/routes/auth-docs.ts`, `src/components/ui/time-picker.tsx`.

Rujukan: RBAC `docs/backend/rbac-matrix.md`, kontrak API `docs/backend/api-contract.yaml`, desain `DESIGN.md`.
