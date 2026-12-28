# Walkthrough pengujian API US-01 melalui Scalar

Panduan ini digunakan System Analyst untuk memeriksa autentikasi, Google OAuth, Account Linking, onboarding, sesi, dan pembatasan akses yang tersedia melalui HTTP. Jalankan pengujian pada checkout yang akan direview dan gunakan akun serta data sintetis.

## 1. Siapkan lingkungan uji

### Opsi A · Uji API lokal dan Google OAuth di Windows

1. Siapkan Git, Node.js 22 atau lebih baru, npm, dan PostgreSQL 18. Gunakan branch atau commit yang tercantum pada PR. Dari root repository, jalankan `npm ci`.
2. Pastikan port 3000 kosong. Hentikan server Next.js yang sebelumnya Anda jalankan pada port tersebut.
3. Gunakan Google OAuth Client jenis **Web application** khusus pengujian. Daftarkan Authorized redirect URI persis `http://localhost:3000/api/auth/callback/google`. Bila konfigurasi Google berada dalam mode **Testing**, tambahkan akun yang dipakai sebagai test user.
4. Buat `.env.local` di root repository. Isi placeholder dengan nilai lokal. Gunakan `AUTH_SECRET` acak minimal 32 byte.

   ```dotenv
    GOOGLE_CLIENT_ID=<client-id-uji>
    GOOGLE_CLIENT_SECRET=<client-secret-uji>
    AUTH_ORIGIN="http://localhost:3000"
    AUTH_SECRET=<rahasia-acak-lokal>
   ```

5. Jalankan dari PowerShell:

   ```powershell
   bun run build
     powershell -NoProfile -ExecutionPolicy Bypass -File scripts/test-backend-local.ps1 -GoogleLive
   ```

   Jika PostgreSQL terpasang di lokasi lain, tambahkan `-PostgresBin "C:\path\ke\bin"` pada perintah runner. Runner membuat database PostgreSQL sementara, memasang migration, dan meneruskan koneksi database ke Next.js.
6. Tunggu sampai server siap di `http://localhost:3000`. Buka `GET /api/students/study-programs` dan pastikan respons `200` memuat sepuluh kode dari katalog aplikasi. Status `404` pada endpoint ini bisa menunjukkan server masih memakai build lama. Biarkan terminal berjalan sampai bukti selesai dicatat. Akhiri sesi uji dengan Ctrl+C agar runner dapat membersihkan database sementara. Run berikutnya memakai database baru.

Siapkan dua akun Google uji untuk memeriksa Mahasiswa baru dan penautan akun lokal dalam satu run. Alur Mahasiswa baru langsung mencatat identitas Google sehingga akun Google tersebut sudah tertaut setelah skenario pertama. Jika hanya ada satu akun Google uji, jalankan kedua skenario pada database sementara yang berbeda.

### Opsi B · Uji API lokal dengan database development

Gunakan opsi ini jika sedang menguji registrasi, login, profil, sesi, dan logout lewat Scalar tanpa Google Client. Buat database PostgreSQL khusus pengujian dan isi `.env.local` dengan `AUTH_ORIGIN=http://localhost:3000`, `AUTH_SECRET`, dan `DATABASE_URL` yang menunjuk database uji. Setelah `npm ci`, jalankan:

```powershell
npm run db:migrate -- --apply
npm run dev
```

Kosongkan kedua variabel Google jika OAuth tidak diuji. Pada database yang siap, `POST /api/auth/google/authorize` menghasilkan `503 SERVICE_UNAVAILABLE` saat kedua variabel Google kosong. Tandai kasus Google sebagai **Terblokir** pada laporan run tersebut.

## 2. Kirim request dari Scalar

1. Buka [Scalar](http://localhost:3000/api/docs). Bagian **Autentikasi**, **Google OAuth**, dan **Profil Mahasiswa** memuat endpoint yang diuji. Spesifikasi JSON tersedia di [OpenAPI](http://localhost:3000/api/doc).
2. Klik operasi dari sidebar, pilih **Test Request**, pastikan targetnya `http://localhost:3000`, lalu gunakan **Body → Raw** untuk memasukkan JSON dan klik **Send**. Untuk POST dan PUT gunakan `Content-Type: application/json`. Jika editor menampilkan isian **Origin**, gunakan `http://localhost:3000` tanpa garis miring di akhir. Browser menentukan header Origin aktual dari halaman asal.
3. Jalankan rangkaian login, profil, dan logout dalam profil browser yang sama. Cookie sesi `HttpOnly` dikirim otomatis oleh browser pada origin yang sama. Untuk memastikan sesi aktif, buka [GET /api/auth/me](http://localhost:3000/api/auth/me) langsung di browser yang sama.
4. Untuk OAuth, buka `data.authorizationUrl` yang baru diterima dalam profil browser yang sama. Browser mengikuti redirect ke halaman tujuan. Periksa status callback `303` dan header `Location` pada tab **Network** dengan **Preserve log**. Tujuan seperti `/onboarding`, `/dashboard/settings`, atau dashboard dapat menampilkan 404 saat halaman frontend belum tersedia. Gunakan status callback dan respons `/api/auth/me` sebagai bukti backend.

## 3. Registrasi, login lokal, profil, dan logout

Mulai dari sesi anonim. Jalankan **Check API health** dan pastikan `GET /api/health` merespons `200 {"status":"ok"}`. Kemudian jalankan **Ambil identitas dan tujuan navigasi akun aktif** dan pastikan `GET /api/auth/me` merespons `401 UNAUTHENTICATED`. Gunakan **Ambil kode Program Studi yang tersedia** untuk memeriksa `data.codes` sebelum mengisi profil.

### Registrasi dan sesi Mahasiswa A

Jalankan **Daftar akun Mahasiswa** melalui `POST /api/auth/sign-up`. Email dan password di bawah adalah contoh sintetis untuk database uji.

```json
{
  "name": "Mahasiswa Uji A",
  "email": "scalar-a@example.test",
  "password": "SandiSintetis-Scalar-Uji-A-2026"
}
```

Harapkan `201` dengan `data.nextAction: "verifyEmail"` dan `data.codeSent: true`. Arahkan SMTP ke kotak masuk uji agar kode dapat dibaca. Ulangi payload yang sama dan harapkan `409 EMAIL_ALREADY_REGISTERED`. Untuk uji manipulasi role, pakai email sintetis lain dan tambahkan `"role": "admin"` dan `"verifierUnit": "keuangan"`. Harapkan `422 VALIDATION_ERROR`.

Pada **Masuk dengan email dan password**, kirim objek berisi `email` dan `password` Mahasiswa A ke `POST /api/auth/sign-in`. Password salah menghasilkan `401 INVALID_CREDENTIALS`. Password benar sebelum verifikasi menghasilkan `403 EMAIL_VERIFICATION_REQUIRED`. Jalankan **Verifikasi email dengan kode enam digit** dengan body `{"code":"<kode dari email uji>"}` pada browser yang sama dan harapkan `200`. Bila kode habis, gunakan **Kirim ulang kode verifikasi email** dengan `{}`. Setelah terverifikasi, login dengan password benar menghasilkan `200` dengan `role: "mahasiswa"`, `verifierUnit: null`, `profileComplete: false`, dan `nextPath: "/onboarding"`. Cek identitas lewat `GET /api/auth/me`.

### Onboarding Mahasiswa A

Jalankan **Lengkapi profil Mahasiswa yang sedang masuk** melalui `PUT /api/students/me/profile`.

```json
{
  "name": "Mahasiswa Uji A",
  "nim": "3012510799",
  "studyProgramCode": "IF"
}
```

1. Sebelum menyimpan data valid, ganti kode prodi menjadi `TIDAK_TERDAFTAR`. Harapkan `422 VALIDATION_ERROR` pada `studyProgramCode`. Kode prodi peka huruf besar dan kecil.
2. Gunakan kembali `IF`. Harapkan `200`, `profileComplete: true`, dan `nextPath: "/dashboard/mahasiswa"`. Cek hasil yang sama lewat `GET /api/auth/me`.
3. Ulangi dengan payload identik, lalu dengan data yang berbeda. Keduanya harus menghasilkan `409 PROFILE_ALREADY_COMPLETED`. Periksa `GET /api/auth/me` untuk memastikan nama dan status profil sesuai penyimpanan pertama.
4. Untuk uji keunikan NIM, buat Mahasiswa B dengan email baru, login sebagai B, lalu kirim NIM Mahasiswa A saat B masih belum onboarding. Harapkan `409 NIM_ALREADY_USED`. Untuk memeriksa penetapan pemilik dari sesi, coba tambah field `userId` pada body B dan harapkan `422 VALIDATION_ERROR`.
5. Jalankan **Cabut sesi aktif** melalui `POST /api/auth/logout` dengan body `{}`. Harapkan `204` dengan body kosong. Cek `GET /api/auth/me` kembali dan harapkan `401 UNAUTHENTICATED`. Panggil logout sekali lagi. Kontrak mengembalikan `204` juga untuk sesi yang sudah dicabut. `GET /api/auth/me` harus tetap `401`.

## 4. Google OAuth untuk Mahasiswa baru

1. Dalam sesi anonim, buka **Mulai autentikasi Google**. Kirim `POST /api/auth/google/authorize` dengan body `{}`. Harapkan `200` dengan `data.authorizationUrl`.
2. Buka URL tersebut dan pilih akun Google uji yang belum pernah didaftarkan atau diprovisioning di database ini. Harapkan callback `303` ke `/onboarding`.
3. Jalankan `GET /api/auth/me`. Harapkan `200`, `role: "mahasiswa"`, `verifierUnit: null`, dan `profileComplete: false`.
4. Lengkapi profil dengan kode `SI` dan NIM sintetis baru, misalnya `3022510799`. Harapkan `200`, `profileComplete: true`, dan `nextPath: "/dashboard/mahasiswa"`. Konfirmasi ulang lewat `GET /api/auth/me`.
5. Logout sebelum berpindah skenario.

## 5. Penautan Google ke akun lokal dan login ulang

Gunakan email akun Google uji lain yang belum terhubung. Buat Mahasiswa lokal dengan email tersebut melalui Sign Up. Jika hanya satu akun Google uji tersedia, gunakan run database terpisah sesuai bagian persiapan.

| Langkah di Scalar dan browser | Hasil yang diharapkan |
|---|---|
| Dengan sesi anonim, panggil `POST /api/auth/google/authorize` dengan `{}` dan lakukan consent. | Callback `303` menuju `/sign-in?authError=ACCOUNT_LINK_REQUIRED`. `/api/auth/me` tetap `401`. |
| Gunakan `POST /api/auth/sign-in` dengan email dan password lokal. Catat ID pada `/api/auth/me` secara lokal. | `200` dengan sesi aktif. |
| Jalankan **Periksa status penautan Google akun aktif** melalui `GET /api/auth/google/link-status` sebelum dan setelah consent. | Sebelum linking `canLinkGoogle: true`. Setelah linking `googleLinked: true` dan `canLinkGoogle: false`. |
| Pada **Mulai penautan akun Google**, kirim `POST /api/auth/google/link` dengan objek `{"password":"..."}` berisi password yang salah. | `403 REAUTHENTICATION_FAILED`. |
| Ulangi **Mulai penautan akun Google** dengan password lokal benar. Buka URL yang baru diterima dan pilih akun Google dengan email yang sama. | POST `200`. Callback `303` menuju `/dashboard/settings?bagian=tautan&status=linked`. `/api/auth/me` tetap `200` dengan ID awal. |
| Ulangi permintaan link dengan password lokal benar untuk akun yang sudah tertaut. | `409 GOOGLE_ACCOUNT_CONFLICT`. |
| Logout dan cek `/api/auth/me`, lalu gunakan **Mulai autentikasi Google** dengan `{}` dan consent lagi. | Setelah logout `/me` bernilai `401`. Sesudah login Google, `/me` kembali `200` dengan ID yang sama, role yang sama, dan status profil yang sesuai. |

Catat hasil perbandingan ID sebagai **sama** atau **berbeda**. Jumlah baris akun dan relasi Google diperiksa pada suite PostgreSQL, sebagaimana dijelaskan dalam [matriks bukti](google-oauth-verification.md#matriks-bukti).

## 6. Akun Admin, Verifikator, dan pembatasan akses

Untuk pengujian Google live staf di kemudian hari, minta operator menyiapkan file provisioning uji di luar repository. Di `.env.local`, isi `AUTH_STAFF_SECRET_FILE` dengan path file tersebut sebelum mengaktifkan runner `-GoogleLive`. File berisi satu Admin dan enam Verifikator sesuai [format provisioning](implementation.md#provisioning). Email staf yang dipilih harus cocok dengan akun Google uji. Untuk review #107, gunakan fixture Google bertanda tangan sebagai bukti penautan staf sesuai [laporan integrasi](auth-integration-107.md).

1. Login memakai akun staf yang diprovisioning. Cek `GET /api/auth/me` untuk setiap akun. Admin harus memiliki `role: "admin"`, `verifierUnit: null`, dan `nextPath: "/dashboard/admin"`. Verifikator harus memiliki `role: "verifikator"`, unit sesuai provisioning, dan `nextPath: "/dashboard/verifikator/{verifierUnit}"`. `profileComplete` bernilai `null` untuk staf.
2. Uji keenam unit sesuai akun provisioning: `perpustakaan`, `akademik`, `kaprodi`, `keuangan`, `laboratorium`, dan `kemahasiswaan`.
3. Dalam sesi staf, jalankan `PUT /api/students/me/profile` dengan payload Mahasiswa yang valid. Harapkan `403 FORBIDDEN`. Gunakan logout sebelum berpindah akun.
4. Untuk setiap akun staf yang memiliki Google test user, ulangi skenario di bagian 5 menggunakan identitas Google staf tersebut. Setelah login ulang, bandingkan ID, role, unit, dan tujuan dashboard. Semuanya harus sama dengan hasil login lokal.

Pembatasan akses berkas milik Mahasiswa lain, lintas unit, dan assignment Kaprodi diperiksa oleh [tes policy RBAC](../../tests/backend/policy.test.ts). Operasi berkas dan pemantauan pendaftar belum tersedia sebagai endpoint pada sub-issue ini.

## 7. Kegagalan yang bisa diperiksa dari browser

| Percobaan | Hasil yang diharapkan |
|---|---|
| Batalkan consent pada transaksi Google yang masih valid. | Callback `303` dengan `authError=OAUTH_CANCELLED` pada tujuan login atau linking. |
| Buka `GET /api/auth/callback/google` tanpa state. | `400 INVALID_OAUTH_STATE`. |
| Mulai consent dan tunggu lebih dari 10 menit sebelum menyelesaikannya. | Callback menolak transaksi dengan `400 INVALID_OAUTH_STATE`. Gunakan request authorize baru untuk melanjutkan. |
| Request valid ke profil atau penautan Google setelah logout. | `401 UNAUTHENTICATED`. |

Nonce salah, ID token kedaluwarsa, issuer atau audience salah, dan email belum terverifikasi dicakup fixture bertanda tangan. Gunakan hasil regresi untuk kasus yang sulit dihasilkan lewat consent sungguhan.

## 8. Catat hasil dan tangani hambatan

Catat commit atau versi PR, waktu uji, jenis runner, ID skenario, metode dan path, status dan perilaku yang diharapkan, hasil aktual, serta status **Lulus**, **Gagal**, atau **Terblokir**. Contoh bukti yang dapat dibagikan:

| Kasus | Harapan | Aktual | Status |
|---|---|---|---|
| Login ulang setelah penautan | `GET /api/auth/me` `200`, ID sama | Isi saat uji | Isi saat uji |

Sertakan `error.code` dan `error.requestId` jika tersedia. Redaksi nama, email, NIM, ID akun, password, isi `.env.local`, cookie, URL OAuth, query callback, dan token sebelum membagikan tangkapan layar atau log.

| Gejala | Pemeriksaan |
|---|---|
| `503 SERVICE_UNAVAILABLE` pada authorize | Pastikan memakai instance yang benar pada port 3000. Mode dev membutuhkan `DATABASE_URL` dan migration. Mode `-GoogleLive` memasok koneksi database secara otomatis dan memeriksa kedua variabel Google. |
| `403 CSRF_ORIGIN_REJECTED` | Buka Scalar di origin aplikasi yang sama dengan `AUTH_ORIGIN`. Gunakan `localhost` secara konsisten dan tanpa slash penutup pada nilai Origin. |
| `401 UNAUTHENTICATED` setelah login | Buka `/api/auth/me` di browser yang sama. Periksa host/port, profil browser, status sesi, dan apakah request Scalar berjalan langsung terhadap origin yang sama. |
| Google menampilkan `redirect_uri_mismatch` | Cocokkan URI di Google dengan `http://localhost:3000/api/auth/callback/google`. |
| Callback mengembalikan `INVALID_OAUTH_STATE` | Gunakan URL authorize yang baru dari browser yang sama. Memulai authorize lain dapat mengganti cookie transaksi. Transaksi juga dapat kedaluwarsa atau sudah digunakan. |
| `422` pada `studyProgramCode` | Gunakan kode dari `GET /api/students/study-programs`, misalnya `IF` atau `SI`. |
| `429 RATE_LIMITED` | Tunggu sesuai header `Retry-After`, lalu ulangi kasus. |
| Callback menuju `?authError=OAUTH_FAILED` | Catat waktu, kode publik, serta `stage` dan `reason` dari audit backend jika tersedia. |

Regresi otomatis opsional pada Windows. Jalankan setelah build. Runner melakukan regresi dengan PostgreSQL sementara dan menutup server smoke setelah selesai.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/test-backend-local.ps1 -HttpSmoke
```

Sumber pemeriksaan: [Kontrak OpenAPI](api-contract.yaml), [Panduan implementasi](implementation.md), dan [Bukti uji Google OAuth](google-oauth-verification.md).
