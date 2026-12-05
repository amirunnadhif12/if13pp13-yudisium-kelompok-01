# Dokumentasi Implementasi Frontend Autentikasi & Route Guard (Issue #105)

Dokumen ini menjelaskan implementasi pengelolaan status autentikasi, *Role-Based Navigation*, *Route Guard*, dan *Logout* pada sisi frontend **SIYudisium UISI** sesuai [Issue #105](https://github.com/amirunnadhif12/if13pp13-yudisium-kelompok-01/issues/105) dan kontrak [api-contract.yaml](../backend/api-contract.yaml).

---

## 1. Pengelolaan Status Autentikasi

- **Provider**: `AuthProvider` ([`src/components/auth/auth-provider.tsx`](../../src/components/auth/auth-provider.tsx)) membungkus seluruh aplikasi di [`src/app/layout.tsx`](../../src/app/layout.tsx).
- **Sumber Kebenaran**: `fetchCurrentUser()` ([`src/lib/auth-client.ts`](../../src/lib/auth-client.ts)) memanggil `GET /api/auth/me` (`cache: "no-store"`, `credentials: "same-origin"`) untuk memperoleh objek `CurrentUser` (`id`, `name`, `email`, `role`, `verifierUnit`, `profileComplete`, `nextPath`), serta `fetchGoogleLinkStatus()` (`GET /api/auth/google/link-status`) untuk menentukan `canLinkGoogle`.
- **Katalog Program Studi**: `OnboardingForm` mengambil daftar kode program studi yang diizinkan dari `GET /api/students/study-programs` (`fetchStudyPrograms()`).
- **Penautan Google**: Dashboard menampilkan tombol penautan untuk akun yang memenuhi syarat. Halaman callback menampilkan konfirmasi sukses setelah backend mengonfirmasi `googleLinked` pada sesi aktif.
- **State yang Dikelola**:
  - `loading`: sedang memverifikasi sesi ke server.
  - `authenticated`: sesi aktif dan objek `CurrentUser` tersedia.
  - `unauthenticated`: tidak ada sesi atau sesi kedaluwarsa (`401`).
  - `unavailable`: layanan autentikasi sementara tidak tersedia (`503`/jaringan), disertai tombol coba ulang.

---

## 2. Role-Based Navigation & Route Guard

Komponen guard berada di [`src/components/auth/route-guard.tsx`](../../src/components/auth/route-guard.tsx) dan menggunakan allowlist `resolveSafeNextPath()` di [`src/lib/auth-types.ts`](../../src/lib/auth-types.ts).

| Route | Guard | Aturan Akses |
|---|---|---|
| `/sign-in`, `/sign-up` | `GuestOnlyGuard` | Jika sudah login (`authenticated`), otomatis diarahkan ke `user.nextPath`. |
| `/onboarding` | `ProtectedRouteGuard` (`allowedRoles={["mahasiswa"]}`, `requireIncompleteProfile`) | Khusus Mahasiswa dengan `profileComplete === false`. Role lain atau profil sudah lengkap dialihkan ke `user.nextPath`. |
| `/dashboard` | Redirect entry | Mengarahkan pengguna login ke `user.nextPath`, atau ke `/sign-in` bila belum login. |
| `/dashboard/mahasiswa` | `ProtectedRouteGuard` (`allowedRoles={["mahasiswa"]}`, `requireCompleteProfile`) | Mahasiswa dengan `profileComplete === false` dialihkan ke `/onboarding`; role lain ke `user.nextPath`. |
| `/dashboard/verifikator/[unit]` | `ProtectedRouteGuard` (`allowedRoles={["verifikator"]}`, `requiredVerifierUnit={unit}`) | Validasi `[unit]` terhadap 6 unit resmi (`perpustakaan`, `akademik`, `kaprodi`, `keuangan`, `laboratorium`, `kemahasiswaan`). Unit atau role yang tidak cocok dialihkan ke `user.nextPath`. |
| `/dashboard/admin` | `ProtectedRouteGuard` (`allowedRoles={["admin"]}`) | Khusus role `admin`; role lain dialihkan ke `user.nextPath`. |
| `/auth/link` | `ProtectedRouteGuard` | Halaman penautan akun Google untuk pengguna yang sudah memiliki sesi aktif (`POST /api/auth/google/link`). |

---

## 3. Fitur Logout

- Komponen: `LogoutButton` ([`src/components/auth/logout-button.tsx`](../../src/components/auth/logout-button.tsx)), terpasang pada `PortalShell` di seluruh dashboard dan pada `OnboardingForm`.
- Alur:
  1. Memanggil `POST /api/auth/logout` dengan `Content-Type: application/json` dan body `{}`.
  2. Saat sukses (`204`), state `AuthProvider` dikosongkan dan pengguna diarahkan ke `/sign-in`.
  3. Bila server mengembalikan `503` (pencabutan sesi belum dapat dipastikan), pesan error ditampilkan inline tanpa menghapus sesi secara sepihak.

---

## 4. Verifikasi Lokal

```powershell
npm run lint
npm run build
```

- Saat backend `US-01` aktif, pengujian dapat dilakukan untuk seluruh kombinasi role (`mahasiswa` belum lengkap → `/onboarding`, `mahasiswa` lengkap → `/dashboard/mahasiswa`, `verifikator` 6 unit → `/dashboard/verifikator/{unit}`, `admin` → `/dashboard/admin`) serta skenario akses silang antar role/unit dan Logout.
- Uji browser dengan respons API fixture memverifikasi callback linking, visibilitas tombol untuk akun lokal dan akun Google, penyimpanan profil dengan katalog, katalog kosong, penanganan `401` dan profil yang sudah lengkap, serta pemulihan dashboard setelah `503`. Suite PostgreSQL memeriksa status penautan pada akun Google baru serta akun lokal sebelum dan sesudah linking. Verifikasi Google sungguhan dicatat di [hasil uji OAuth](../backend/google-oauth-verification.md).
