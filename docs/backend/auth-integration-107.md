# Integrasi autentikasi dan pengujian multi-role (#107)

Pengujian mencakup autentikasi dan RBAC US-01 pada Next.js dan PostgreSQL lokal. Setiap eksekusi memakai database sementara dan akun sintetis. Untuk review #107, tim memakai fixture Google bertanda tangan untuk memeriksa Account Linking pada Admin dan keenam unit Verifikator. Pengujian Google sungguhan untuk staf dijadwalkan terpisah setelah akun khusus uji tersedia.

## Cara menjalankan regresi

Prasyarat Windows adalah dependency proyek, PostgreSQL 18 lokal, dan Chrome. Pasang `playwright-core` di direktori sementara di luar repo jika ingin menjalankan uji browser.

```powershell
$qaTools = Join-Path ([IO.Path]::GetTempPath()) 'yudisium-107-qa'
npm.cmd install --prefix $qaTools --no-save --no-package-lock --ignore-scripts playwright-core
$env:YUDISIUM_PLAYWRIGHT_MODULE = Join-Path $qaTools 'node_modules/playwright-core'
$env:YUDISIUM_CHROMIUM_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm.cmd run build
powershell -NoProfile -File scripts/test-backend-local.ps1 -HttpSmoke
```

Runner membuat cluster PostgreSQL lokal, menjalankan migrasi dan suite backend, memulai Next.js dari hasil build, lalu menguji endpoint HTTP dan browser. Tanpa `YUDISIUM_PLAYWRIGHT_MODULE`, runner berhenti setelah smoke HTTP. Untuk instalasi PostgreSQL di lokasi lain, berikan `-PostgresBin` pada runner.

## Test case dan jejak acceptance criteria

| AC #107 | Skenario dan hasil yang diperiksa | Bukti |
| --- | --- | --- |
| 1 | Isi Sign In dengan password salah, lalu benar. API memberi `401`, lalu `200` dengan sesi dan tujuan onboarding. | Browser dan backend |
| 2 | Daftar dari UI. API memberi `201` dan akun masuk sebagai `mahasiswa`. Email duplikat dan payload role/unit ditolak. | Browser dan backend |
| 3 | Login Google untuk akun baru, profil belum lengkap, email belum terverifikasi ditolak. | Callback dengan fixture bertanda tangan. [Bukti historis Google live](google-oauth-verification.md#matriks-bukti). |
| 4 | Akun yang emailnya cocok memperoleh `ACCOUNT_LINK_REQUIRED`. Setelah penautan eksplisit dan login ulang, ID, role, dan unit sama, serta hanya ada satu akun dan satu relasi Google. | Fixture untuk Mahasiswa, Admin, dan enam unit. Bukti Google live historis tersedia untuk Mahasiswa. |
| 5 | Isi NIM dan `SI`, simpan, lalu buka portal. NIM duplikat dan kode prodi di luar katalog ditolak. | Browser, HTTP, dan backend |
| 6 | Login sebagai Mahasiswa, Admin, dan tiap unit Verifikator. Bandingkan URL aktual dengan `nextPath` dan jalur yang diharapkan. | Browser dan backend |
| 7 | Policy memakai pemilik dari data server. Endpoint onboarding hanya mengubah profil pemilik sesi. | Policy dan backend |
| 8–9 | Setiap Verifikator boleh melihat dashboard unitnya. Semua pasangan lintas unit dialihkan. Policy memeriksa akses dokumen dan kesesuaian prodi untuk Kaprodi. | Browser dan policy server |
| 10 | Admin masuk ke dashboard Admin. Policy mengizinkan pemantauan pendaftar oleh Admin. | Browser dan policy. Endpoint pemantauan belum tersedia di lingkup US-01. |
| 11 | Pengunjung diarahkan ke Sign In saat membuka halaman terlindungi. API terlindungi memberi `401`. | Browser dan HTTP |
| 12–13 | Klik Keluar dan ulang buka dashboard dari tab lain. Sesi lama yang masih dipegang test client menghasilkan `401` setelah logout. Suite juga menguji masa berlaku. | Browser, HTTP, dan backend |
| 14–16 | Catat regresi dan batas bukti, lalu serahkan hasil kepada reviewer untuk persetujuan. | Bagian hasil di bawah. Persetujuan reviewer masih menunggu. |

AC 8 Parent US-01 mengikuti [ADR 0006](adr/0006-account-linking.md). Email yang cocok memulai linking. Penautan memerlukan sesi lokal, verifikasi ulang password, dan consent Google. Reviewer perlu mengonfirmasi interpretasi ini.

## Review white-box untuk System Analyst

Untuk tiap baris di bawah, cocokkan aturan bisnis dengan fungsi yang menegakkannya. Buka tes yang ditautkan dan periksa hasil yang dituntut oleh `assert`, lalu cocokkan nama tes dengan log eksekusi pada commit yang direview.

| AC | Bagian kode yang diperiksa | Bukti yang harus terlihat |
| --- | --- | --- |
| 2 · Role pendaftaran | Handler `signUp` menetapkan role `mahasiswa` dan unit `null`. [Kode](../../src/server/auth/routes.ts#L23) | Tes memeriksa role dan unit yang tersimpan serta penolakan role atau unit yang dikirim lewat pendaftaran publik. [Tes](../../tests/backend/local-cases.ts#L18) |
| 3–4 · Google dan Account Linking | `userFromGoogle` menangani email cocok lewat `ACCOUNT_LINK_REQUIRED`. `linkGoogle` menyimpan relasi ke akun lokal. [Kode](../../src/server/auth/google.ts#L24) | Fixture bertanda tangan menguji akun Google baru dan email belum terverifikasi. Tes penautan membandingkan ID, role, dan unit sebelum dan sesudah login Google, serta menghitung satu akun dan satu relasi Google per identitas. [Tes OAuth](../../tests/backend/google-cases.ts#L91) · [Tes linking](../../tests/backend/google-cases.ts#L188) |
| 5 dan 7 · Onboarding satu kali dan kepemilikan | Handler `profile` mengambil ID dari sesi. `completeStudentProfile` mengunci baris akun dan memeriksa NIM sebelum menyimpan. [Handler](../../src/server/auth/routes.ts#L49) · [Transaksi](../../src/server/auth/profile.ts#L9) | Tes memeriksa penolakan `userId` dari payload, penolakan `409` untuk submit ulang, dan nama hasil simpan pertama tetap muncul di portal setelah uji dua tab. [Tes backend](../../tests/backend/local-cases.ts#L112) · [Tes browser](../../scripts/test-auth-browser.mjs#L73) |
| 6–10 · Dashboard, pemilik, unit, dan izin Admin | `authUser` menentukan `nextPath`. `documentScope`, `canAccessDocument`, dan `canMonitorApplicants` menerapkan izin server. [Kode](../../src/server/auth/policy.ts#L13) | Tes policy mencakup pemilik sendiri dan pemilik lain, 36 pasangan unit, pembatasan prodi Kaprodi, serta izin pemantauan Admin. Playwright membuktikan navigasi dashboard. Cakupan akses dokumen dan pemantauan pendaftar diperiksa pada policy. [Tes policy](../../tests/backend/policy.test.ts) · [Tes browser](../../scripts/test-auth-browser.mjs#L109) |
| 11–13 · Sesi dan logout | `requireSession` menolak sesi yang tidak valid. Handler `logout` mencabut sesi. [Pemeriksaan sesi](../../src/server/auth/require-session.ts#L5) · [Handler logout](../../src/server/auth/routes.ts#L57) | Tes memeriksa `204` saat logout dan `401` saat sesi lama dipakai lagi, termasuk setelah sesi kedaluwarsa. [Tes](../../tests/backend/local-cases.ts#L72) |

**Pemeriksaan cepat RBAC.** Dari root repo, jalankan `node --import tsx --test tests/backend/policy.test.ts`. Tiga tes ini berjalan tanpa PostgreSQL dan tanpa kredensial Google. Untuk bukti seluruh alur, pakai runner di [Cara menjalankan regresi](#cara-menjalankan-regresi), termasuk Playwright untuk navigasi dan onboarding dua tab.

**Catatan yang ditempel di review PR setelah verifikasi.** Isi berdasarkan hasil eksekusi reviewer dan pilih **Approve** jika hasilnya memenuhi cakupan yang disepakati.

```text
Review white-box #107 pada commit <SHA>.
Saya memeriksa aturan role registrasi, penautan akun, onboarding satu kali,
RBAC pemilik dan unit, serta invalidasi sesi terhadap kode dan assertion tes.
Hasil policy RBAC <lulus/gagal>. Bukti <tautan log>.
Hasil regresi backend, HTTP, dan Playwright <lulus/gagal>. Bukti <tautan log>.
Account Linking staf diverifikasi melalui fixture Google bertanda tangan.
Keputusan reviewer dan temuan yang tersisa <isi berdasarkan hasil>.
```

## Matriks akses

| Akun | Dashboard yang diizinkan | Pemeriksaan lintas akses |
| --- | --- | --- |
| Mahasiswa | `/onboarding` sebelum lengkap dan `/dashboard/mahasiswa` sesudah lengkap | Dashboard Admin dialihkan. Policy menolak sumber daya milik Mahasiswa lain. |
| Admin | `/dashboard/admin` | Dashboard Mahasiswa dan keenam unit dialihkan. Policy mengizinkan pemantauan pendaftar. |
| Verifikator Perpustakaan | `/dashboard/verifikator/perpustakaan` | Lima unit lain, Mahasiswa, dan Admin dialihkan. |
| Verifikator Akademik | `/dashboard/verifikator/akademik` | Lima unit lain, Mahasiswa, dan Admin dialihkan. |
| Verifikator Kaprodi | `/dashboard/verifikator/kaprodi` | Lima unit lain, Mahasiswa, dan Admin dialihkan. Policy juga menguji prodi yang ditugaskan. |
| Verifikator Keuangan | `/dashboard/verifikator/keuangan` | Lima unit lain, Mahasiswa, dan Admin dialihkan. |
| Verifikator Laboratorium | `/dashboard/verifikator/laboratorium` | Lima unit lain, Mahasiswa, dan Admin dialihkan. |
| Verifikator Kemahasiswaan | `/dashboard/verifikator/kemahasiswaan` | Lima unit lain, Mahasiswa, dan Admin dialihkan. |

Matriks browser memeriksa navigasi. Matriks policy server memeriksa 36 pasangan unit untuk membaca dan memproses dokumen. Operasi dokumen belum memiliki endpoint pada lingkup ini.

## Temuan dan regresi

1. **P1 · Penolakan onboarding dari tab lama.** Buka onboarding akun yang sama di dua tab. Simpan dari tab pertama. Simpan data berbeda dari tab kedua. Harapkan `409 PROFILE_ALREADY_COMPLETED`, pesan penolakan di form, dan kolom terkunci. Klik **Lanjutkan ke Portal**, lalu cocokkan nama dashboard dengan penyimpanan pertama.
2. **P2 · Dokumentasi berbeda dari respons aktual.** OpenAPI, Scalar, walkthrough, dan dokumen desain dulu menyebut sukses untuk submit ulang dengan payload identik. Acuan dikoreksi menjadi `409`. Smoke HTTP memeriksa payload identik, payload berbeda, nama tersimpan dari `/api/auth/me`, dan deskripsi OpenAPI yang disajikan aplikasi.

**Tindak lanjut di luar cakupan review #107:** Uji consent Google sungguhan untuk Admin dan Verifikator setelah akun uji staf tersedia. Lihat [panduan OAuth](google-oauth-verification.md).

## Hasil eksekusi

Eksekusi 5 Desember 2026 pada branch `test/auth-integration-107`, berbasis `main` di `584e04d`.

| Pemeriksaan | Hasil |
| --- | --- |
| Lint, TypeScript, build produksi | Lulus. |
| PostgreSQL sementara dan kontrak OpenAPI | 23 pengujian lulus, 0 gagal. Termasuk migrasi, sesi, fixture Google bertanda tangan, dan Account Linking lintas role/unit. |
| Smoke HTTP dan Scalar | Lulus. Dua submit ulang menghasilkan `409 PROFILE_ALREADY_COMPLETED`. API `/me` mempertahankan nama awal. OpenAPI hasil build mendeklarasikan respons `409` dan menjelaskan kapan respons itu diberikan. |
| Playwright dengan Chrome | Lulus. Sign Up, Sign In gagal dan berhasil, onboarding dua tab, logout, redirect Admin, redirect keenam unit, dan 30 percobaan akses dashboard lintas unit. Tombol **Lanjutkan ke Portal** tidak mengirim ulang profil setelah penolakan. |
| Google sungguhan | Preflight konfigurasi lokal lulus. Bukti historis consent Mahasiswa tersedia. Pengujian live staf ditunda dan tidak menjadi syarat review #107. |

Regresi lokal siap diperiksa reviewer. Penutupan #107 menunggu persetujuan reviewer atas hasil integrasi dan bukti regresi dalam cakupan ini. Tidak ada bug kritis yang teramati pada skenario lokal yang dijalankan.
