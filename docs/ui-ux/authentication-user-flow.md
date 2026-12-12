# User Flow Autentikasi & Onboarding

Dokumen ini mendeskripsikan alur navigasi dan interaksi pengguna pada modul autentikasi **SIYudisium UISI**, mencakup Sign In, Sign Up Mahasiswa, Google OAuth (pengguna baru & pengguna lama), Onboarding Mahasiswa, serta pengalihan otomatis berdasarkan role dan kelengkapan profil.

---

## 1. Alur Ringkas Autentikasi (End-to-End)

```mermaid
flowchart TD
    Start(["Pengguna membuka / atau /sign-in"]) --> Choice{"Pilih metode masuk"}

    Choice -- "Daftar Mahasiswa baru" --> SignUp["/sign-up (Isi Nama, Email, Kata Sandi)"]
    SignUp --> SignUpSubmit{"POST /api/auth/sign-up"}
    SignUpSubmit -- "409 EMAIL_ALREADY_REGISTERED" --> SignUpErr["Tampilkan banner Email Sudah Digunakan + link ke /sign-in"]
    SignUpSubmit -- "201 Created" --> VerifyEmail["/verify-email (Masukkan kode dari email)"]
    VerifyEmail -- "200 Email terverifikasi" --> SignInReg["Buka /sign-in, isi email dan tampilkan konfirmasi satu kali"]

    Choice -- "Email & Kata Sandi" --> SignIn["Submit POST /api/auth/sign-in"]
    SignIn -- "401 INVALID_CREDENTIALS" --> SignInErr["Tampilkan banner kredensial tidak valid"]
    SignIn -- "403 EMAIL_VERIFICATION_REQUIRED" --> VerifyEmail
    SignIn -- "200 OK + nextPath" --> RoleRedirect

    Choice -- "Lanjutkan dengan Google" --> GoogleAuth["POST /api/auth/google/authorize -> Redirect Google"]
    GoogleAuth --> GoogleCallback["GET /api/auth/callback/google"]
    GoogleCallback -- "Gagal / Dibatalkan / Konflik" --> SignInOAuthErr["Redirect /sign-in?authError={code}"]
    GoogleCallback -- "Sukses" --> RoleRedirect

    RoleRedirect{"Cek role & status profil dari server (nextPath)"}
    RoleRedirect -- "Mahasiswa & profileComplete = false" --> Onboarding["/onboarding (Isi Nama, NIM, Program Studi)"]
    Onboarding --> OnboardingPut{"PUT /api/students/me/profile"}
    OnboardingPut -- "409 NIM_ALREADY_USED" --> OnboardingErr["Tampilkan error NIM sudah digunakan"]
    OnboardingPut -- "200 OK" --> DashMhs["/dashboard/mahasiswa"]

    RoleRedirect -- "Mahasiswa & profileComplete = true" --> DashMhs
    RoleRedirect -- "Verifikator (unit valid)" --> DashVerif["/dashboard/verifikator/{verifierUnit}"]
    RoleRedirect -- "Admin" --> DashAdmin["/dashboard/admin"]
```

---

## 2. Alur Sign In (Email & Kata Sandi)

1. Pengguna (Mahasiswa, Verifikator, atau Admin) membuka `/sign-in` (pengguna yang mengakses `/` langsung diarahkan ke `/sign-in`).
2. Pengguna mengisi **Email** dan **Kata Sandi** (tersedia tombol ikon mata untuk menampilkan/menyembunyikan kata sandi).
3. Saat tombol **Masuk** ditekan:
   - Validasi sisi klien memeriksa format email dan kelengkapan kata sandi.
   - Tombol berubah ke state *loading* (`Sedang masuk…`) dan seluruh input dinonaktifkan sementara.
4. Frontend mengirim `POST /api/auth/sign-in`:
   - **Sukses (`200`)**: Server menerbitkan cookie sesi dan mengembalikan objek `CurrentUser` berisi `nextPath`. Frontend mengarahkan ke `nextPath`.
   - **Gagal (`401 INVALID_CREDENTIALS`)**: Menampilkan pesan error umum tanpa membocorkan apakah email terdaftar atau kata sandi salah.
   - **Email belum terverifikasi (`403 EMAIL_VERIFICATION_REQUIRED`)**: Membuka `/verify-email`. Pengguna dapat meminta kode baru.
   - **Rate limited (`429 RATE_LIMITED`)**: Menampilkan peringatan agar pengguna menunggu beberapa saat.

---

## 3. Alur Sign Up Mahasiswa

Pendaftaran publik **hanya diperuntukkan bagi Mahasiswa**. Akun Verifikator dan Admin disediakan secara internal oleh kampus.

1. Dari `/sign-in`, pengguna menekan tautan **Daftar sekarang** menuju `/sign-up`.
2. Pengguna mengisi **Nama Lengkap**, **Email**, **Kata Sandi** (8–128 karakter, simbol boleh, spasi biasa hanya boleh di tengah, emoji ditolak), dan **Konfirmasi Kata Sandi**.
3. Saat tombol **Daftar Akun Mahasiswa** ditekan:
   - Form memakai aturan kata sandi yang sama dengan backend, menghitung karakter Unicode, dan menampilkan pesan pada field yang perlu diperbaiki. Konfirmasi harus persis sama dengan kata sandi.
   - Frontend mengirim `POST /api/auth/sign-up`.
4. Respons server:
   - **Sukses (`201`)**: Server membuat akun Mahasiswa yang menunggu verifikasi. Frontend membuka `/verify-email`. Pengguna memasukkan kode enam digit dari email atau memilih **Kirim ulang kode** jika perlu.
   - **Konflik (`409 EMAIL_ALREADY_REGISTERED`)**: Menampilkan banner peringatan *Email Sudah Digunakan* beserta tautan langsung ke `/sign-in` (berlaku juga jika email tersebut awalnya dibuat melalui Google).
5. Setelah email terverifikasi, frontend membuka `/sign-in`, mengisi email pendaftar, dan menampilkan konfirmasi satu kali melalui state dalam memori.

---

## 4. Alur Google OAuth

### A. Pengguna Baru (Google `sub` dan email belum terdaftar)

1. Pengguna menekan tombol **Lanjutkan dengan Google** di `/sign-in` atau `/sign-up`.
2. Tombol menampilkan state *loading* (`Membuka Google…`) sambil memanggil `POST /api/auth/google/authorize`.
3. Browser diarahkan ke `authorizationUrl` milik Google.
4. Setelah pengguna menyetujui (*consent*), Google kembali ke `/api/auth/callback/google`.
5. Backend membuat akun `mahasiswa` baru (`profileComplete = false`), menerbitkan sesi, dan mengarahkan (`303`) ke `/onboarding`.

### B. Pengguna yang Sudah Terdaftar

| Kondisi Akun | Tindakan Server & UI |
|---|---|
| `google` + `sub` sudah terhubung ke akun lokal | Masuk sebagai pengguna tersebut dan arahkan ke `nextPath` sesuai role & kelengkapan profil saat ini (berlaku untuk Mahasiswa, Verifikator, maupun Admin). |
| Email cocok dengan akun lokal, tetapi Google belum ditautkan | Redirect ke `/sign-in?authError=ACCOUNT_LINK_REQUIRED`. UI menampilkan banner peringatan agar pengguna masuk menggunakan Email & Kata Sandi terlebih dahulu, lalu menautkan Google dari pengaturan akun. |
| Email Google belum terverifikasi | Redirect ke `/sign-in?authError=GOOGLE_EMAIL_UNVERIFIED`. UI menampilkan banner error. |
| Konflik akun Google (`sub` terikat user lain / Google lain sudah tertaut) | Redirect ke `/sign-in?authError=GOOGLE_ACCOUNT_CONFLICT`. UI menampilkan banner error. |
| Pengguna membatalkan layar consent Google | Redirect ke `/sign-in?authError=OAUTH_CANCELLED`. UI menampilkan banner peringatan dan pengguna dapat mencoba lagi. |
| Kegagalan transaksi atau state invalid | Redirect ke `/sign-in?authError=OAUTH_FAILED` (atau `400 INVALID_OAUTH_STATE`). UI menampilkan banner error. |

---

## 5. Alur Onboarding Mahasiswa

Halaman `/onboarding` diisi **satu kali** oleh Mahasiswa yang berstatus `profileComplete: false`, baik yang berasal dari Sign Up lokal (setelah Sign In pertama) maupun dari Google OAuth pengguna baru.

1. Mahasiswa masuk ke `/onboarding` (field **Nama Lengkap** dapat terisi awal dari akun aktif).
2. Mahasiswa mengisi/mengonfirmasi:
   - **Nama Lengkap** (wajib, maks. 120 karakter)
   - **Nomor Induk Mahasiswa (NIM)** (10 digit, dengan tiga digit awal sesuai Program Studi dan digit keenam `1` untuk S1)
   - **Program Studi** (wajib dipilih dari katalog `GET /api/students/study-programs`)
3. Saat tombol **Simpan & Lanjutkan ke Portal** ditekan:
   - Frontend mengirim `PUT /api/students/me/profile`.
   - **Sukses (`200`)**: Profil tersimpan atomik, `profileComplete` menjadi `true`, dan Mahasiswa diarahkan ke `/dashboard/mahasiswa`.
   - **NIM sudah digunakan (`409 NIM_ALREADY_USED`)**: Menampilkan error inline pada field NIM dan banner peringatan.
   - **Profil sudah lengkap (`409 PROFILE_ALREADY_COMPLETED`)**: Menampilkan penolakan di form dan menonaktifkan pengeditan. Tombol **Lanjutkan ke Portal** memuat ulang status pengguna sebelum navigasi.
   - **Belum login (`401`)**: Diarahkan kembali ke `/sign-in`.

---

## 6. Alur Pengalihan Berdasarkan Role (`nextPath`)

Backend menentukan tujuan navigasi setelah login/onboarding melalui properti `nextPath` pada objek `CurrentUser`:

| Role | Kondisi | Tujuan (`nextPath`) |
|---|---|---|
| `mahasiswa` | `profileComplete: false` | `/onboarding` |
| `mahasiswa` | `profileComplete: true` | `/dashboard/mahasiswa` |
| `verifikator` | `verifierUnit: perpustakaan` | `/dashboard/verifikator/perpustakaan` |
| `verifikator` | `verifierUnit: akademik` | `/dashboard/verifikator/akademik` |
| `verifikator` | `verifierUnit: kaprodi` | `/dashboard/verifikator/kaprodi` |
| `verifikator` | `verifierUnit: keuangan` | `/dashboard/verifikator/keuangan` |
| `verifikator` | `verifierUnit: laboratorium` | `/dashboard/verifikator/laboratorium` |
| `verifikator` | `verifierUnit: kemahasiswaan` | `/dashboard/verifikator/kemahasiswaan` |
| `admin` | — | `/dashboard/admin` |
