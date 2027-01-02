---
paths:
  - "src/components/**"
  - "src/hooks/**"
  - "src/app/**/*.tsx"
  - "src/app/globals.css"
---

# Frontend

## Kerangka

- `src/app/layout.tsx`: `ToastProvider` → `AuthProvider`. Sesi dibaca dengan `useAuth()`, sumbernya `GET /api/auth/me`.
- `components/auth/route-guard.tsx`: `GuestOnlyGuard` dan `ProtectedRouteGuard`. Guard hanya untuk navigasi, izin sebenarnya ada di API.
- Tujuan setelah login berasal dari `nextPath`.
- `cacheComponents` aktif: data request di Server Component perlu `<Suspense>` dan `connection()`. Contoh: `app/dashboard/verifikator/[unit]/page.tsx`.
- Karena `cacheComponents`, halaman yang ditinggalkan tetap ada di DOM, tersembunyi, dengan efek yang sudah dibersihkan. Jangan simpan preferensi browser di `useState` sebuah shell: pakai `useStoredPreferences` di `dashboard-preferences.ts`. Atribut yang dibaca `html:has(...)` harus dilepas saat halaman tersembunyi (lihat `DashboardShell`).

| Portal | Shell | Komponen utama |
|---|---|---|
| Admin | `dashboard/admin-workspace.tsx` → `dashboard-shell.tsx` | `admin/admin-dashboard.tsx`, `applications-table.tsx`, `users-table.tsx`, `yudisium-periods.tsx`, `yudisium-requirements.tsx` |
| Mahasiswa | `dashboard/portal-shell.tsx` (di layout) | `dashboard/student-home.tsx` (Beranda, langkahnya dari `studentNextStep` di `src/lib/student-home.ts`), `student-application-workspace.tsx` (menu Pengajuan), `student-revision-workspace.tsx` (menu Perbaikan), hook bersama `use-draft-uploads.ts` dan `use-student-overview.ts`, `requirement-uploads.tsx` (antrean unggah di `src/lib/draft-uploader.ts`), `student-yudisium-availability.tsx` |
| Verifikator | `dashboard-shell.tsx` | `dashboard/verifier-unit-checklist.tsx`, `verifier-queue.tsx`, `verifier-decision-dialog.tsx`, `verifier-document-preview.tsx` |
| Semua peran | `dashboard-shell.tsx` | `settings/settings-workspace.tsx` di `/dashboard/settings?bagian=…`. Data akun lewat `useAccount()`, preferensi browser lewat `useDashboardPreferences()` |

`workspace-shell.tsx` hanya merender `/auth/link`, tetapi juga mengekspor menu dan palet perintah Admin yang dipakai `dashboard-shell.tsx`.

## Pratinjau berkas

- `dashboard/document-viewer.tsx` memakai EmbedPDF (PDFium) untuk PDF dan gambar. Gambar digambar di atas PDF kosong satu halaman supaya zoom, geser, dan gerak bersamanya sama dengan dokumen. Jangan pakai `<iframe>`.
- `verifier-document-preview.tsx` memegang dialog, toolbar, mode Bandingkan, dan penilaian. Mahasiswa memakai dialog yang sama tanpa `items` dan `review`.
- Di UI, sebut berkas dengan kata (`src/lib/file-versions.ts`), bukan kode versi seperti "v1".

## Pola data

- Komponen client memakai `fetch` langsung ke `/api/...`. Tidak ada React Query atau SWR. Respons berbentuk `{ data }` atau `{ error: { code, message } }`.
- Verifikator: pakai `useVerifierData`, `requestVerifier`, dan tipe hasil `z.infer` di `dashboard/verifier-applications-data.ts`. Filter antrean disimpan di URL.
- Impor dari `src/server` ke komponen client hanya dengan `import type`.
- Tipe dan label bersama ada di `src/lib`, misalnya `VERIFIER_UNIT_LABELS`.

## Dialog Admin

- Tindakan pada pengajuan memakai `admin/application-action-dialog.tsx`. Dialog ini bisa dibuka di atas dialog detail dan tidak bisa ditutup saat menyimpan. Jawaban yang hilang disebut "belum bisa dipastikan", bukan gagal.
- Toast berada di bawah dialog. Bila dialog tetap terbuka setelah aksi, tunjukkan hasilnya di dalam dialog.

## Desain

Sebelum mengubah tampilan, baca bagian terkait di `DESIGN.md` (cari judul `##`), tidak perlu seluruhnya. Token ada di `src/app/globals.css`.

- Dashboard mengikuti bagian "Dashboard portal" di `DESIGN.md`: teks 14px, kontrol desktop 36px, target sentuh 44px, judul lewat `PageHeader`.
- Dashboard memakai primary navy dari template. Halaman auth tetap merah dan tidak ikut diubah. Status Ditolak dan Perlu Revisi memakai token semantiknya sendiri.
- Ikuti "Lima aturan visual" di `DESIGN.md`: radius konsentris, spasi kelipatan 4, `shadow-card`/`shadow-overlay`, elevasi permukaan gelap, dan 60/30/10.
- Dukung tema terang/gelap, layar sempit, dan `prefers-reduced-motion`.
- Skeleton untuk muat awal, pertahankan data lama saat memuat ulang, spinner di tombol yang memulai aksi.
- Pakai komponen `components/ui` dan `animate-ui` yang ada sebelum membuat baru.
