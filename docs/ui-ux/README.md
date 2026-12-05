# UI/UX Autentikasi & Onboarding — SIYudisium UISI

Dokumentasi perancangan antarmuka, user flow, dan spesifikasi komponen untuk sistem autentikasi **Yudisium & Wisuda Management (SIYudisium UISI)** sesuai [Issue #103](https://github.com/amirunnadhif12/if13pp13-yudisium-kelompok-01/issues/103).

## Tautan Desain & Acuan

| Sumber | Keterangan |
|---|---|
| [Figma — Desain_Yudisium_PPPL (Auth & Login)](https://www.figma.com/design/Jytk4DzsOMmlpbtxDSk3p2/Desain_Yudisium_PPPL?node-id=15-2&t=mKX3jkjU35TAct4v-1) | Desain visual utama halaman autentikasi dan Design System UISI |
| [Spesifikasi Backend Autentikasi](../backend/authentication.md) | Aturan kredensial, Google OIDC, account linking, onboarding, dan sesi |
| [Kontrak API (OpenAPI 3.1)](../backend/api-contract.yaml) | Skema request/response dan kode error resmi |
| [Matriks RBAC](../backend/rbac-matrix.md) | Aturan akses role, 6 unit verifikator, dan `nextPath` redirect |

## Daftar Dokumen

| Dokumen | Isi |
|---|---|
| [User Flow Autentikasi](authentication-user-flow.md) | Diagram alur Sign In, Sign Up Mahasiswa, Google OAuth (pengguna baru & lama), Onboarding, dan pengalihan berbasis role |
| [Spesifikasi Desain & Komponen](authentication-design-spec.md) | Token Design System, spesifikasi komponen UI, state interaktif, responsivitas desktop/mobile, dan mapping kode error API |
| [Implementasi Frontend & Route Guard (#105)](frontend-auth-implementation.md) | Pengelolaan status autentikasi (`GET /api/auth/me`), Role-Based Navigation, Route Guard, Logout, dan shell dashboard |

## Cakupan Halaman

| Halaman | Route | Peruntukan |
|---|---|---|
| Sign In | `/sign-in` | Semua role (Mahasiswa, Verifikator 6 unit, Admin) |
| Sign Up Mahasiswa | `/sign-up` | Khusus pendaftaran mandiri Mahasiswa |
| Onboarding Mahasiswa | `/onboarding` | Pelengkapan profil (Nama, NIM, Program Studi) satu kali untuk Mahasiswa dengan `profileComplete: false` |

## Traceability Acceptance Criteria (Issue #103)

| AC | Kriteria | Pemenuhan |
|---|---|---|
| AC 1 | Desain Sign In mencakup Email & Password dan Google OAuth | Halaman `/sign-in` (`SignInForm` + `GoogleAuthButton`) |
| AC 2 | Desain Sign Up hanya menyediakan pendaftaran untuk Mahasiswa | Halaman `/sign-up` (`SignUpForm`) dengan badge *Pendaftaran Khusus Mahasiswa* |
| AC 3 | Desain onboarding menyediakan input NIM dan Program Studi | Halaman `/onboarding` (`OnboardingForm`) dengan konfirmasi Nama, NIM, dan pilihan Program Studi |
| AC 4 | Tersedia desain untuk loading, validasi, dan kegagalan autentikasi | State loading tombol, validasi per-field, serta `AuthAlert` untuk error kredensial, konflik email/NIM, dan error OAuth |
| AC 5 | Alur pengguna baru dan pengguna yang sudah memiliki akun didokumentasikan | [User Flow Autentikasi](authentication-user-flow.md) |
| AC 6 | Alur pengalihan berdasarkan role telah didefinisikan | [User Flow — Pengalihan Berdasarkan Role](authentication-user-flow.md#6-alur-pengalihan-berdasarkan-role-nextpath) |
| AC 7 | Desain responsif tersedia untuk desktop dan mobile | Split-screen desktop (`580px` + `860px`) & header ringkas mobile di `AuthShell` |
| AC 8 | Seluruh komponen menggunakan Design System yang disepakati | Token UISI Crimson (`#C8102E`), Orange (`#EA580C`), `Plus Jakarta Sans`, surface `#F8FAFC` |
| AC 9 | Hasil desain mendapat persetujuan reviewer | Menunggu review pada Issue #103 |
| AC 10 | Desain dan spesifikasi dapat digunakan sebagai acuan implementasi frontend | [Spesifikasi Desain & Komponen](authentication-design-spec.md) |
