# Spesifikasi Desain & Komponen Autentikasi

Dokumen ini menjadi acuan teknis bagi Developer Frontend untuk menjaga konsistensi implementasi visual, interaksi, dan integrasi API pada modul autentikasi **SIYudisium UISI**.

---

## 1. Design System Tokens

### Warna Utama & Status

| Token | Hex | Penggunaan |
|---|---|---|
| Brand Primary (UISI Crimson) | `#C8102E` | Tombol CTA utama, badge portal, tautan aktif, focus ring |
| Brand Primary Dark | `#991B1B` | Titik akhir gradasi panel kiri (`115.8deg`) |
| Brand Primary Hover | `#A60D26` | State hover tombol CTA utama |
| Brand Secondary (UISI Orange) | `#EA580C` | Aksen badge onboarding & highlight informasi |
| Accent Bar / Soft Orange | `#FDBA74` / `#FED7AA` | Garis aksen panel kiri, subteks panel kiri, border info box |
| Surface Page | `#F8FAFC` | Latar belakang halaman utama |
| Card Surface | `#FFFFFF` | Latar belakang kartu form |
| Border Subtle | `#E2E8F0` | Border kartu dan garis pemisah (`atau`) |
| Border Input | `#CBD5E1` | Border default input & tombol Google |
| Text Primary | `#0F172A` / `#18181B` | Judul halaman dan teks nilai input |
| Text Secondary | `#334155` / `#475569` | Label field dan deskripsi form |
| Status Success | `#15803D` (bg `#F0FDF4`, border `#BBF7D0`) | Banner berhasil & indikator syarat password terpenuhi |
| Status Warning | `#9A3412` (bg `#FFF7ED`, border `#FED7AA`) | Banner peringatan OAuth / duplikasi email & info NFR-01 |
| Status Error | `#DC2626` / `#991B1B` (bg `#FEF2F2`, border `#FECACA`) | Pesan error validasi field dan kegagalan autentikasi |

### Tipografi

- **Font Family**: `Plus Jakarta Sans` (di-load via `next/font/google`, fallback `ui-sans-serif, system-ui, sans-serif`).
- **Skala yang digunakan pada modul Auth**:
  - Brand Title: `20px` Bold (`#FFFFFF`)
  - Hero Headline (Panel Kiri): `28px` Bold (`#FFFFFF`)
  - Card Page Title: `24px` Bold (`#18181B`)
  - Body / Input: `13px–14px` Regular/Medium
  - Field Label: `12px` SemiBold (`#334155`)
  - Pill Badge / Helper / Info Box: `11px–12px` Medium/Bold

### Aset SVG

| File | Lokasi | Ukuran |
|---|---|---|
| `logo-siyudisium.svg` | `public/assets/logo-siyudisium.svg` | `46×46` (Desktop), `38×38` (Mobile) |
| `badge-yudisium-period.svg` | `public/assets/badge-yudisium-period.svg` | `98×70` |

---

## 2. Struktur Layout & Responsivitas

Komponen pembungkus: `AuthShell` ([`src/components/auth/auth-shell.tsx`](../../src/components/auth/auth-shell.tsx)).

| Breakpoint | Perilaku Layout |
|---|---|
| **Desktop (`lg` ≥ 1024px, acuan Figma `1440×900`)** | Split-screen horizontal: panel brand kiri lebar tetap `580px` (`padding: 56px`, gradasi Crimson UISI) + area kanan fleksibel (`#F8FAFC`) dengan kartu form `max-w-[480px]` (`padding: 40px`, `rounded-[16px]`, `border-[#E2E8F0]`) terpusat vertikal & horizontal. |
| **Mobile & Tablet (`< 1024px`)** | Panel kiri disembunyikan (`hidden lg:flex`); digantikan header brand ringkas di bagian atas (`logo-siyudisium.svg` + nama aplikasi + pill periode pada `sm+`). Kartu form mengisi lebar layar dengan padding `24px` (`px-4 py-8` pada container). |

---

## 3. Spesifikasi Halaman & Komponen

### A. Halaman Sign In (`/sign-in`)

- **Komponen**: `SignInForm` ([`src/components/auth/sign-in-form.tsx`](../../src/components/auth/sign-in-form.tsx))
- **Elemen**:
  1. Pill badge `Portal Terpadu UISI`
  2. Judul `Masuk ke SIYudisium` + subjudul
  3. Slot banner kontekstual (`?registered=1`, `?authError=...`, atau error API)
  4. Input **Email** (`type="email"`, `autoComplete="email"`)
  5. Input **Kata Sandi** (`type="password" | "text"` dengan tombol toggle `EyeIcon` / `EyeOffIcon`)
  6. Tombol primary **Masuk** (`h-[46px]`, `#C8102E`)
  7. Pemisah `atau` + `GoogleAuthButton` (`Lanjutkan dengan Google`)
  8. Tautan navigasi: *Belum punya akun Mahasiswa? Daftar sekarang* → `/sign-up`
  9. Info box NFR-01 (*Deteksi Peran Otomatis*)

### B. Halaman Sign Up Mahasiswa (`/sign-up`)

- **Komponen**: `SignUpForm` ([`src/components/auth/sign-up-form.tsx`](../../src/components/auth/sign-up-form.tsx))
- **Elemen**:
  1. Pill badge `Pendaftaran Khusus Mahasiswa`
  2. Judul `Daftar Akun Mahasiswa` + keterangan bahwa akun Verifikator/Admin disediakan oleh kampus
  3. Input **Nama Lengkap** (maks. 120 karakter)
  4. Input **Email**
  5. Input **Kata Sandi** dengan tombol tampil/sembunyikan dan meter saran **Lemah**, **Sedang**, atau **Kuat**. Tooltip muncul saat ikon mata mendapat hover atau fokus keyboard, dan disembunyikan saat field kata sandi sedang diisi. Meter menghitung jenis karakter (huruf kapital, huruf kecil, angka, simbol). Empat jenis menjadi **Kuat** mulai 8 karakter dan tiga jenis mulai 12 karakter. Skor meter tidak menentukan apakah formulir dapat dikirim. Validasi pendaftaran mensyaratkan 8–128 karakter. Spasi biasa hanya boleh di tengah. Simbol diperbolehkan dan emoji ditolak.
  6. Input **Konfirmasi Kata Sandi** + toggle tampil/sembunyikan
  7. Tombol primary **Daftar Akun Mahasiswa**
  8. Pemisah `atau` + `GoogleAuthButton` (`Daftar / Lanjutkan dengan Google`)
  9. Tautan kembali: *Sudah memiliki akun? Masuk di sini* → `/sign-in`

Aturan di [`src/lib/password-rules.ts`](../../src/lib/password-rules.ts) dipakai oleh form dan server. Kontrak `SignUpInput` tercatat di [`docs/backend/api-contract.yaml`](../backend/api-contract.yaml).

Setelah pendaftaran, `/verify-email` menampilkan satu input numerik dengan enam kotak Animate UI. Pengguna bisa mengetik, menempel kode, atau memakai autofill OTP. Pesan di dekat input menjelaskan masa berlaku lima menit dan kegagalan kode. **Kirim ulang kode** meminta kode baru. **Verifikasi email** melanjutkan ke Sign In setelah berhasil.

### C. Halaman Onboarding Mahasiswa (`/onboarding`)

- **Komponen**: `OnboardingForm` ([`src/components/auth/onboarding-form.tsx`](../../src/components/auth/onboarding-form.tsx))
- **Elemen**:
  1. Pill badge `Onboarding Mahasiswa • Langkah 1 dari 1`
  2. Judul `Lengkapi Profil Mahasiswa` + subjudul
  3. Input **Nama Lengkap** (mendukung prefill dari `?name=...` atau sesi aktif)
  4. Input **Nomor Induk Mahasiswa (NIM)** (`inputMode="numeric"`, 10 digit, dengan validasi kode Program Studi dan jenjang S1)
  5. Dropdown **Program Studi** (daftar `STUDY_PROGRAMS` di `auth-constants.ts`)
  6. Tombol primary **Simpan & Lanjutkan ke Portal**
  7. Info box pengingat bahwa profil hanya diisi satu kali

---

## 4. Matriks State Komponen

| State | Perilaku Visual |
|---|---|
| **Default** | Input border `#CBD5E1`, background `#FFFFFF`, tombol CTA `#C8102E` |
| **Focus** | Border `#C8102E` dengan focus ring `ring-2 ring-[#C8102E]/20` |
| **Validation Error** | Border input `#DC2626`, ring `#DC2626]/20`, teks error `#DC2626` tepat di bawah field terkait |
| **Loading / Submitting** | Ikon spinner `LoaderIcon` (`animate-spin`), label berubah (`Memproses...` / `Mendaftarkan Akun...` / `Menyimpan Profil...` / `Menghubungkan ke Google...`), seluruh input & tombol `disabled` |
| **Success** | `AuthAlert` varian `success` (hijau) sebelum navigasi ke `/sign-in?registered=1` atau `nextPath` |
| **API / OAuth Error** | `AuthAlert` varian `error` (merah) atau `warning` (oranye) di atas form |

---

## 5. Mapping Kode Error API ke Tampilan UI

| Sumber | Kode Error | Varian Alert | Tampilan / Tindakan UI |
|---|---|---|---|
| `POST /api/auth/sign-in` | `INVALID_CREDENTIALS` | `error` | Pesan umum: email/kata sandi tidak sesuai atau sarankan login Google |
| `POST /api/auth/sign-up` | `EMAIL_ALREADY_REGISTERED` | `warning` + field error | Banner *Email Sudah Digunakan* dengan tautan langsung ke `/sign-in` |
| `PUT /api/students/me/profile` | `NIM_ALREADY_USED` | `error` + field error | Sorot field NIM & tampilkan pesan bahwa NIM sudah dipakai akun lain |
| `PUT /api/students/me/profile` | `PROFILE_ALREADY_COMPLETED` | `success` | Perbarui status sesi (`refreshUser`) dan arahkan ke `/dashboard/mahasiswa` |
| Semua endpoint mutasi | `VALIDATION_ERROR` | field error + `error` | Petakan `error.fields[]` ke masing-masing input |
| Semua endpoint | `RATE_LIMITED` (`429`) | `error` | Minta pengguna menunggu beberapa saat sebelum mencoba lagi |
| Callback Google (`?authError=`) | `ACCOUNT_LINK_REQUIRED` | `warning` | Jelaskan agar masuk dengan Email & Kata Sandi dulu lalu tautkan Google |
| Callback Google (`?authError=`) | `OAUTH_CANCELLED` | `warning` | Informasikan pembatalan dan persilakan klik ulang tombol Google |
| Callback Google (`?authError=`) | `GOOGLE_EMAIL_UNVERIFIED` | `error` | Minta pengguna memakai akun Google dengan email terverifikasi |
| Callback Google (`?authError=`) | `GOOGLE_ACCOUNT_CONFLICT` | `error` | Informasikan akun Google terhubung ke akun lain / tidak cocok |
| Callback Google (`?authError=`) | `LINK_SESSION_EXPIRED` | `warning` | Minta pengguna masuk ulang sebelum menautkan Google |
| Callback Google (`?authError=`) | `OAUTH_FAILED` / `INVALID_OAUTH_STATE` | `error` | Tampilkan pesan kegagalan transaksi & sarankan mencoba ulang |
