# Implementasi backend US-01

Rancangan dan kontrak yang disetujui tersedia di [indeks backend](README.md) dan [OpenAPI](api-contract.yaml). Implementasi memakai Next.js Route Handlers, PostgreSQL, Drizzle, dan Better Auth melalui adapter PostgreSQL. Jalur Google berjalan melalui modul OIDC server yang disetujui. Cookie sesi ditandatangani dengan Better Auth dan dibaca kembali melalui adapter database. Route Handler memakai runtime Node.js bawaan serta membaca data privat per request.

## File utama

| Lokasi | Fungsi |
|---|---|
| `src/server/db/schema.ts`, `drizzle.config.ts`, `drizzle/` | Empat tabel autentikasi, constraint, indeks, dan migration `0000_us01_auth` serta `0001_email_verification` |
| `src/server/auth/session.ts`, `credentials.ts`, `password.ts` | Pendaftaran atomik, password scrypt, sesi Better Auth, cookie, dan pencabutan |
| `src/server/auth/email-verification.ts`, `email-delivery.ts` | Cookie verifikasi email dan pengiriman kode melalui SMTP |
| `src/server/auth/google.ts`, `google-provider.ts` | Authorization Code, PKCE S256, nonce, transaksi OAuth dan linking eksplisit |
| `src/server/auth/require-session.ts`, `policy.ts`, `profile.ts` | Guard autentikasi, role dan scope, dan onboarding |
| `src/app/api/`, `src/server/auth/routes.ts` | Endpoint dan penanganan validasi, origin, rate limit, dan error |
| `scripts/`, `tests/backend/` | Provisioning staf, migration, cleanup, cluster uji sementara, dan verifikasi |

## Konfigurasi lokal

Siapkan PostgreSQL khusus development. Simpan pengaturan berikut di `.env.local` yang diabaikan Git. Isikan nilai dari konfigurasi lokal atau pengelola rahasia.

| Variabel | Keterangan |
|---|---|
| `DATABASE_URL` | Connection string PostgreSQL development atau lingkungan yang disetujui. |
| `AUTH_ORIGIN` | Origin persis tanpa garis miring penutup, misalnya `http://localhost:3000`. Untuk akses nonlokal, gunakan HTTPS. |
| `AUTH_SECRET` | Rahasia acak minimal 32 byte. Semua instance dalam satu lingkungan menggunakan nilai yang sama. Pergantian nilai menginvalidasi cookie, kode verifikasi, dan transaksi Google yang sedang berjalan. |
| `AUTH_SMTP_URL` | Koneksi SMTP untuk pendaftaran publik, reset kata sandi, dan email hasil pemeriksaan. Gunakan `smtps://USER:PASS@HOST:465` atau `smtp://USER:PASS@HOST:587` dengan STARTTLS untuk host nonlokal. Encode karakter khusus pada kredensial sebagai komponen URL. |
| `AUTH_SMTP_FROM` | Alamat pengirim yang diizinkan penyedia SMTP. Untuk uji lokal, gunakan alamat pengirim dan kotak masuk uji yang dikelola tim. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Isi keduanya setelah menyiapkan OAuth client jenis Web application. Jika keduanya kosong, operasi mulai Google menghasilkan `503` dan kredensial lokal tetap tersedia. |
| `AUTH_CLIENT_IP_HEADER` | Opsional. Atur hanya jika reverse proxy menghapus nilai kiriman klien lalu memasukkan satu alamat IP tepercaya. |
| `AUTH_STAFF_SECRET_FILE` | Khusus provisioning. Path file JSON dari pengelola rahasia, dengan hak akses terbatas. Simpan file di luar repo. |

Katalog Program Studi berada di [modul bersama](../../src/lib/study-programs.ts). Endpoint katalog dan validasi onboarding memakai sepuluh kode yang sama di semua lingkungan. Kode peka terhadap huruf besar dan kecil.

Daftarkan redirect URI Google persis sebagai `AUTH_ORIGIN/api/auth/callback/google`. Gunakan OAuth client terpisah per lingkungan. Callback memeriksa state, signature, issuer, audience, expiry, nonce, `azp` jika relevan, sub, serta email terverifikasi. State dienkripsi, terikat pada cookie browser selama 10 menit, dan dikonsumsi atomik di PostgreSQL. Memulai consent kedua di browser yang sama mengganti cookie transaksi pertama. Access token, refresh token, dan ID token Google tidak ditulis ke database.

Untuk menerapkan migration pada database development yang sudah dipilih, jalankan:

```powershell
npm run db:migrate -- --apply
npm run dev
```

Jalankan `npm run db:generate` setelah perubahan skema untuk meninjau migration berikutnya. `npm run auth:cleanup` menghapus sesi, state OAuth, dan counter rate limit yang sudah kedaluwarsa. Jadwalkan cleanup sesuai operasi hosting.

## Database development tim di Supabase

Supabase menyediakan PostgreSQL untuk development tim. Next.js tetap mengakses database melalui `pg` dan Drizzle. Login, sesi, Google OAuth, verifikasi email, dan reset kata sandi memakai konfigurasi Better Auth dan SMTP yang sudah ada.

1. Buka project Supabase development SIYudisium. Di **Integrations → Data API**, matikan **Enable Data API** sebelum menerapkan migration karena tabel autentikasi ada di schema `public`. Jika project juga melayani aplikasi lain yang bergantung pada Data API, gunakan project development khusus SIYudisium. [Pengaturan Data API Supabase](https://supabase.com/docs/guides/api/securing-your-api#disable-the-data-api)
2. Di **Connect**, salin URI **Session pooler** port `5432`. Dari **Database → Settings → SSL Configuration**, unduh sertifikat CA dan simpan di luar repo. Untuk koneksi terenkripsi dari pooler ke PostgreSQL, aktifkan juga **Enforce SSL on incoming connections**. Koordinasikan pengaktifan jika project sedang dipakai karena koneksi yang aktif akan terputus. [Koneksi PostgreSQL Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Pengaturan SSL Supabase](https://supabase.com/docs/guides/platform/ssl-enforcement)
3. Simpan hanya `DATABASE_URL` di `.env.supabase.local` di root repo untuk menjalankan migration. Pakai password database yang telah di-encode sebagai komponen URL bila memuat karakter khusus. Sesuaikan host, project ref, dan path sertifikat dengan nilai dari dashboard. Contoh berikut memakai path Windows yang sudah di-encode. Git mengabaikan `.env.supabase.local` dan `.env.local`.

   ```dotenv
   DATABASE_URL="postgresql://postgres.PROJECT_REF:PASSWORD@POOLER_HOST:5432/postgres?sslmode=verify-full&sslrootcert=C%3A%2FProjects%2Fcerts%2Fsupabase-dev.crt"
   ```

4. Satu anggota tim menjalankan migration saat skema siap dipasang. Gunakan terminal bersih karena `DATABASE_URL` yang sudah tersedia di environment terminal mengalahkan nilai dari file. Tunggu keluaran `AUTH_MIGRATION_APPLIED`. Simpan riwayat migration di `drizzle/` melalui Git untuk perubahan skema berikutnya.

   ```powershell
   node --import tsx --env-file=.env.supabase.local scripts/migrate-auth.ts --apply
   ```

5. Untuk menjalankan aplikasi dengan Supabase, simpan salinan `.env.local` lama di luar repo, lalu salin baris `DATABASE_URL` baru ke `.env.local` dan mulai ulang server development. Uji login atau onboarding dengan akun uji tim. Untuk kembali ke PostgreSQL lokal, pulihkan URL lama di `.env.local` dan mulai ulang server.

Undang anggota yang memerlukan akses dashboard melalui **Organization → Team** dengan hak yang sesuai. Simpan kredensial database di pengelola rahasia tim dan gunakan akun serta NIM sintetis dalam database bersama. Jalankan suite backend di PostgreSQL sementara sebagaimana dijelaskan pada bagian [verifikasi](#verifikasi-yang-dapat-diulang). [Akses anggota Supabase](https://supabase.com/docs/guides/platform/access-control#manage-organization-members)

## Provisioning

File JSON harus berupa array tujuh objek, satu Admin dan satu Verifikator untuk setiap unit. Setiap objek berisi `name`, `email`, `role`, `verifierUnit`, dan `password`. Admin memakai `verifierUnit: null`. Unit Verifikator mengikuti [matriks RBAC](rbac-matrix.md). Siapkan password berbeda untuk masing-masing akun dengan 32 byte acak yang dikodekan base64url. Serahkan kredensial melalui kanal yang disetujui.

```powershell
npm run auth:provision
```

Provisioning transaksi dapat diulang. Akun yang role, unit, dan metode masuknya sudah sesuai dilewati, tanpa merotasi password. Benturan dengan akun lain menggagalkan seluruh batch. Fixture testing dibangkitkan oleh suite terpisah. Daftar akun staf sebenarnya dan prosedur rotasi kredensial awal merupakan tanggung jawab operator.

## Manajemen Pengguna

`/dashboard/admin/users` memakai pola sidebar inset, breadcrumb, tabel, dan paginasi dari template Better Auth Starter. Identitas memakai logo SIYudisium. [Lisensi template](admin-template-license.txt)

Terapkan migration `0003_admin_account_controls` sebelum memakai Manajemen Pengguna. Daftar, detail, penugasan, dan tindakan akun memerlukan sesi Admin. `GET /api/admin/users/detail?userId=…` membaca identitas, status profil, status akses, dan riwayat perubahan. Admin dapat menetapkan semua role pada semua akun. Penugasan Kaprodi wajib menyertakan Program Studi. `POST /api/admin/users` menerima `freeze`, `unfreeze`, dan `delete` setelah konfirmasi. Hapus akun menghapus profil, kredensial, dan sesi. Riwayat tindakan Admin tetap tersimpan.

## Dokumentasi API interaktif

Buka `/api/docs` untuk Scalar atau `/api/doc` untuk JSON OpenAPI 3.1. Registrasi metadata ada di `src/server/api/routes/auth-docs.ts` dan memakai skema input Zod dari handler. Kontrak YAML tetap menjadi acuan untuk perubahan kontrak.

Jalankan operasi dengan sesi dari origin aplikasi yang sama. Browser mengirim Origin dan cookie yang tersedia. Untuk callback Google, mulai OAuth dari browser yang sama agar cookie state dan sesi pemrakarsa tersedia.

## Alur untuk frontend dan reviewer

| Endpoint | Pemeriksaan |
|---|---|
| `POST /api/auth/sign-up` | Kirim nama, email, password, dan Origin. `201` mengirim `nextAction: "verifyEmail"`, status `codeSent`, dan cookie verifikasi. Role/unit dari klien ditolak `422`. Jika SMTP belum dikonfigurasi, pendaftaran menghasilkan `503`. |
| `POST /api/auth/email/verify` | Kirim `{ "code": "123456" }` dari browser yang mendapat cookie verifikasi. `200` menandai email terverifikasi dan membersihkan cookie verifikasi. |
| `POST /api/auth/email/resend` | Kirim `{}` dengan cookie verifikasi untuk meminta kode baru. |
| `POST /api/auth/sign-in` | Kirim email dan password. `200` mengirim DTO dan cookie sesi. Ikuti `data.nextPath`. `403 EMAIL_VERIFICATION_REQUIRED` memperbarui cookie verifikasi untuk akun tertunda. |
| `GET /api/auth/me` | Kirim cookie aktif. Respons berisi DTO akun atau `401`. |
| `GET /api/auth/google/link-status` | Kirim cookie aktif. Respons menjelaskan apakah akun punya password lokal, sudah tertaut ke Google, dan masih dapat ditautkan. |
| `GET /api/students/study-programs` | Ambil kode dari katalog yang juga dipakai validator onboarding. |
| `PUT /api/students/me/profile` | Kirim nama, NIM, dan kode Program Studi. Sesi menentukan pemilik. NIM duplikat `409` dan kode di luar katalog `422`. |
| `POST /api/auth/google/authorize` | Body `{}` dengan Origin. Arahkan browser ke `data.authorizationUrl`. |
| `GET /api/auth/callback/google` | Google mengembalikan `state` dan `code` atau `error`. Browser mengikuti `303`. State invalid atau telah dipakai menghasilkan `400`. |
| `POST /api/auth/google/link` | Kirim password akun lokal dan cookie sesi. Arahkan browser ke URL yang diberikan. Callback harus membawa sesi pemrakarsa yang sama. |
| `POST /api/auth/logout` | Body `{}` dengan Origin. `204` mengakhiri sesi pemanggil. Replay cookie lama ke `/api/auth/me` menghasilkan `401`. |

Cookie lokal bernama `yudisium_session`, sedangkan HTTPS memakai `__Host-yudisium_session` dengan `Secure`, `HttpOnly`, `SameSite=Lax`, dan path `/`. Masa berlaku tetap delapan jam. Logout mencabut satu sesi. Query dan pemrosesan berkas di sub-issue domain menggunakan `documentScope` untuk filter dan policy tindakan. Kaprodi membutuhkan assignment Program Studi yang berasal dari server. Admin hanya punya policy pemantauan sesuai ruang lingkup saat ini.

## Verifikasi yang dapat diulang

```powershell
npm run typecheck
npm run lint
npm run build
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/test-backend-local.ps1 -HttpSmoke
npm audit
```

Runner Windows membuat cluster PostgreSQL 18 sementara di loopback, membuat database `yudisium_test`, menjalankan migration dua kali untuk memeriksa idempotensi, kemudian menghapus cluster setelah berhenti. Gunakan `-PostgresBin` bila lokasi instalasi berbeda. Untuk platform lain, set `YUDISIUM_TEST_DATABASE_URL` ke database lokal kosong bernama `yudisium_test` dan jalankan `npm run test:backend`. Uji integrasi memeriksa respons terhadap OpenAPI. Google diuji dengan pertukaran kode tiruan dan token bertanda tangan. `-HttpSmoke` menguji routing Next.js hasil build melalui HTTP menggunakan database sementara yang sama.

Untuk menguji Google langsung, daftarkan callback di lingkungan uji. Mulai Google pada browser, periksa `303` menuju onboarding bagi akun baru, lalu uji akun staf yang sudah diprovisioning. Email cocok harus menghasilkan `ACCOUNT_LINK_REQUIRED` sampai pengguna login lokal dan melakukan linking dari sesi yang sama. Gunakan Network panel atau klien HTTP yang tidak otomatis mengikuti redirect jika tujuan UI belum tersedia.

Panduan terbaru untuk uji Google langsung, skenario browser, dan matriks bukti tersedia di [verifikasi Google OAuth](google-oauth-verification.md).

## Bukti verifikasi

| Pemeriksaan | Hasil |
|---|---|
| Type check, lint, build Next.js | Lulus. Build mengenali endpoint autentikasi, katalog, dan status penautan sebagai route dinamis. |
| Migration dan suite backend | PostgreSQL sementara, 22 lulus dan 0 gagal. Migration dijalankan dua kali. Fixture menguji penyimpanan seluruh sepuluh kode Program Studi serta linking dan login ulang untuk Mahasiswa, Admin, dan keenam unit Verifikator. |
| Kontrak API | Respons yang diuji cocok dengan skema OpenAPI, termasuk error, header cache, dan redirect. Operasi autentikasi, profil, katalog, dan status penautan cocok menurut path, metode, dan status respons pada YAML OpenAPI 3.1.1 serta JSON Scalar OpenAPI 3.1.0. |
| Smoke HTTP | Lulus pada hasil build. Halaman awal, Sign Up, Sign In, profil, sesi, Logout, penolakan HEAD pada callback, dan rute privat Better Auth diperiksa. |
| Audit dependensi | `npm audit` dan `bun audit` melaporkan 0 temuan saat verifikasi. |
| Google sungguhan | Login Mahasiswa baru, onboarding, penolakan penautan otomatis, Sign In lokal, linking eksplisit, dan login ulang Google dengan ID yang sama terverifikasi. Lihat [matriks bukti Google](google-oauth-verification.md#matriks-bukti). |
| Audit file kandidat perubahan | Pemeriksaan nilai konfigurasi sensitif lokal dan pola credential, token OAuth/JWT, serta email kampus pada file tracked, index Git, dan file untracked yang tidak diabaikan menghasilkan 0 temuan. `.env.local` diabaikan Git. |

## Audit Acceptance Criteria

| Sub-Issue AC | Hasil dan bukti |
|---|---|
| 1, 2, 3, 6, 7 | Regresi registrasi, hashing scrypt, constraint unik email dan NIM, konkurensi signup, penolakan role/unit dari payload publik, dan pemeriksaan jumlah akun serta relasi setelah linking. |
| 4, 5 | Login dan linking Mahasiswa terverifikasi dengan Google sungguhan. Fixture bertanda tangan memeriksa klaim, kegagalan callback, deduplikasi, serta preservasi ID, role dan unit Admin dan keenam Verifikator. Uji browser staf menunggu akun Google khusus uji. |
| 8, 9, 10, 11, 12 | Provisioning dan policy menguji enam unit, sesi anonim, role, kepemilikan Mahasiswa, isolasi lintas unit, dan assignment Kaprodi. Endpoint profil selalu mengambil pemilik dari sesi. Pembatasan pada endpoint berkas domain akan diverifikasi saat endpoint tersebut diintegrasikan. |
| 13, 14, 15 | Logout dan replay sesi, kontrak respons OpenAPI, dokumentasi Scalar, smoke HTTP, dan hasil regresi terdokumentasi. |
| 16 | Menunggu persetujuan reviewer pada tahap In Review. |

| Parent AC | Hasil dan bukti |
|---|---|
| 1 | Halaman autentikasi dan tombol Google berada pada sub-issue frontend. |
| 2, 3, 4, 5 | Autentikasi lokal dan Google, role registrasi publik, penolakan perubahan hak akses dari payload, serta keunikan email terverifikasi di backend. |
| 6, 7, 10 | Onboarding live berhasil. Regresi memeriksa gate pengajuan di policy, keunikan NIM, dan penolakan Sign Up saat email dimiliki akun lokal atau Google. Integrasi gate pengajuan menunggu endpoint domain. |
| 8, 9 | ADR 0006 menerapkan linking eksplisit dengan pembuktian ulang untuk semua role. Alur Mahasiswa terverifikasi live. Preservasi role dan unit staf lulus fixture. [Perbedaan aturan dan bukti](google-oauth-verification.md#alur-final) |
| 11, 12, 13 | Provisioning dan keenam unit lulus. Tujuan navigasi backend untuk role dan unit diuji. Navigasi dan dashboard aktual berada pada sub-issue frontend. |
| 14, 15, 16, 17 | Profil, policy kepemilikan, unit, hak pemantauan Admin, dan guard API diuji. Route guard halaman dan penerapan policy pada endpoint berkas atau pemantauan penuh memerlukan integrasi dalam ruang lingkup terkait. |
| 18, 19, 20 | Penolakan kredensial tidak valid, validasi masa sesi, invalidasi logout dan penolakan reuse lulus. |
| 21 | Regresi backend lulus. Verifikasi end-to-end Parent Issue menunggu integrasi frontend, uji akun Google staf dan penyelesaian sub-issue terkait. |

Backend siap diajukan ke **In Review** dengan cakupan bukti di atas. Peninjauan perlu mengonfirmasi interpretasi Parent AC 8. Uji staf menggunakan fixture dan pengujian browser staf menunggu akun Google uji. Persetujuan reviewer tetap menjadi syarat penyelesaian sub-issue.

- Penggunaan data nyata menunggu format resmi dan bukti kepemilikan NIM serta sumber assignment Kaprodi. Nama tampilan awal pengguna Google diisi dari klaim yang valid atau memakai label Mahasiswa sampai onboarding.
- Jika alamat IP header belum tersedia dari proxy tepercaya, pembatasan memakai bucket global per operasi dan bucket identitas yang relevan. Password lokal mengikuti kontrak tanpa normalisasi Unicode.
## Pencarian workspace

| Permukaan | Sumber dan cakupan | Strategi |
| --- | --- | --- |
| Role, Unit, Program Studi | Pilihan terbatas yang sudah dimuat | Combobox menyaring pilihan di browser |
| Manajemen Pengguna | Daftar akun yang dapat dibaca Admin | API berhalaman. Server menyaring nama, email, NIM, role, dan unit sebelum mengurutkan dan mengambil halaman |
| Data Mahasiswa, pengajuan yudisium, verifikasi, dan audit global | Belum ada daftar pencarian khusus di workspace. Riwayat akses hanya tersedia di detail akun Admin | Untuk daftar yang bertambah, jalankan filter di server dengan scope RBAC resource masing-masing |

`GET /api/admin/users` memakai parameter Drizzle `ILIKE` dengan wildcard masukan yang di-escape. NIM dapat dipakai untuk mencocokkan akun tanpa menambahkannya ke respons. Daftar memilih kolom yang diperlukan UI dan nama provider. Urutan memakai ID sebagai pemecah seri. Command dan TanStack Table tidak menyaring ulang baris dari API.

Cache dalam memori melekat pada komponen Admin yang aktif. Entri segar selama 30 detik, entri lewat lima menit dibuang pada akses berikutnya, dan jumlahnya dibatasi 50. Mutasi akun mengosongkan cache. Logout, pergantian identitas, perubahan scope, atau respons 401/403 membuang hasilnya. Perubahan kueri membatalkan request lama. Kesalahan jaringan dan HTTP 502/503/504 bisa dicoba ulang satu kali. Respons API memakai `Cache-Control: no-store`. Log request Next.js development mengecualikan URL pencarian akun. Pada reverse proxy, hilangkan query string endpoint pencarian dari access log.

### Benchmark pencarian

Jalankan `powershell -ExecutionPolicy Bypass -File scripts/test-backend-local.ps1 -SearchPerformance` dengan PostgreSQL 18 lokal. Runner membuat database baru di loopback dan memakai handler API serta sesi asli dengan data sintetis. Angka berikut berasal dari 10 request berurutan per ukuran dan satu batch lima request paralel. Waktu SQL mengukur `EXPLAIN ANALYZE` pada tahap hitung kecocokan, sementara waktu HTTP mencakup otorisasi, hitung, pengambilan halaman, dan serialisasi.

| Akun cocok | Median HTTP | HTTP terlama dari lima paralel | SQL hitung | Payload JSON |
| ---: | ---: | ---: | ---: | ---: |
| 20 | 6,55 ms | 74,80 ms | 0,045 ms | 6.537 B |
| 21 | 5,25 ms | 17,69 ms | 0,050 ms | 6.537 B |
| 100 | 4,89 ms | 16,75 ms | 0,074 ms | 6.538 B |
| 1.000 | 5,57 ms | 17,91 ms | 0,361 ms | 6.540 B |
| 10.000 | 11,51 ms | 21,74 ms | 2,553 ms | 6.542 B |

PostgreSQL memilih sequential scan untuk pola substring yang mencocokkan seluruh cohort. Indeks B-tree yang ada mendukung keunikan ID, email, dan NIM. Pertimbangkan `pg_trgm` GIN jika profil produksi menunjukkan pencarian substring selektif menjadi bottleneck. Benchmark ini mengukur loopback, sehingga latensi Supabase jarak jauh berada di luar angka tersebut.

## Kinerja Detail Akun

### Jalur request dan keputusan

Menu **Lihat detail akun** membuka dialog dari snapshot baris. Dialog mengirim `GET /api/admin/users/detail` melalui efek setelah dibuka. Route Handler Next.js menandai request sebagai dinamis, lalu meneruskannya ke service. Proyek ini tidak punya middleware atau proxy yang mengulang otorisasi untuk route tersebut. Better Auth memeriksa cookie dan masa berlaku sesi lewat database. Aplikasi memeriksa akun beku, aturan verifikasi email, dan role Admin sebelum membaca akun tujuan. Handler memvalidasi `userId`, membaca akun dan riwayat akses, mengubah tanggal ke ISO, lalu memberi respons JSON `Cache-Control: no-store`.

| Tahap | Sebelum | Sesudah |
| --- | ---: | ---: |
| Sesi dan pengguna yang sedang masuk | Sesi, pengguna Better Auth, dan pembacaan ulang pengguna aplikasi, total 3 | Sesi dan pengguna dalam satu query Better Auth |
| Detail akun dan riwayat | `BEGIN`, baca akun, baca riwayat, `COMMIT`, total 4 | Satu query relasional dengan agregasi riwayat dan snapshot per statement |
| Total operasi PostgreSQL | 7 | 2 |

Unit, kode prodi, dan kelengkapan profil berasal dari kolom akun. Detail tidak meminta sesi milik akun tujuan, kredensial, atau kode verifikasi. Ringkasan metode masuk, waktu masuk terakhir, dan tanggal pembuatan berasal dari baris tabel. Respons detail tetap memakai kontrak yang sama dan menyegarkan field ringkasan yang ada pada kontrak tersebut. Riwayat tetap lengkap, dengan urutan waktu dan ID yang sama.

Pool dipakai ulang per proses, termasuk saat modul Next.js development dimuat ulang dalam proses yang sama. Batas pool tetap 10 koneksi. Timeout koneksi tetap 5 detik, timeout statement 10 detik, dan idle timeout driver 10 detik. Setiap worker/proses punya pool sendiri. Tidak ditemukan bukti kebocoran koneksi atau antrean pool pada uji sekuensial. TLS tetap aktif dengan `verify-full`. Indeks yang diperiksa mencakup PK pengguna, token dan ID pengguna pada sesi, pasangan user–provider, serta user–waktu pada riwayat akses. Tidak ada perubahan indeks atau skema SQL.

### Hasil pengukuran

Baseline dan hasil optimasi menggunakan masing-masing 25 request hangat, sesi Better Auth asli, 10.000 akun sintetis, dan 20 riwayat pada akun yang dibaca. Keduanya memakai handler API yang sama dengan aplikasi, melalui server benchmark HTTP loopback. Baris produksi memakai build Next.js dan database terisolasi yang sama. Angka server lokal mengeluarkan latensi internet.

| Pengukuran | Min | P50 | P95 | Maks |
| --- | ---: | ---: | ---: | ---: |
| Handler lokal sebelum | 2,785 ms | 3,962 ms | 5,968 ms | 7,447 ms |
| Handler lokal sesudah | 2,579 ms | 3,101 ms | 5,972 ms | 6,481 ms |
| Next.js produksi sesudah | 5,183 ms | 6,156 ms | 8,051 ms | 9,451 ms |
| Next.js development sesudah | 7,321 ms | 10,801 ms | 24,306 ms | 314,955 ms |
| Supabase, tujuh perjalanan `SELECT 1` | 733,67 ms | 1.023,72 ms | 1.370,64 ms | 1.384,39 ms |
| Supabase, dua perjalanan `SELECT 1` | 240,98 ms | 309,11 ms | 458,66 ms | 458,84 ms |

Jumlah waktu SQL median di loopback turun dari 1,726 ms ke 1,069 ms. Median autentikasi turun dari 1,888 ms ke 1,417 ms. Sampel sesudah mencatat autentikasi 1,37 ms, RBAC 0,01 ms, validasi 0,03 ms, query detail termasuk waktu aplikasi 1,00 ms, transformasi 0,02 ms, dan serialisasi 0,06 ms. Payload yang setara tetap 5.425 byte. Pada pasangan pengukuran handler pertama, request dingin 50,75 ms sebelum dan 52,29 ms sesudah. Request pertama pada build produksi terakhir 191,51 ms. `EXPLAIN` pada dua query aktual menggunakan indeks token sesi, PK pengguna, dan indeks user–waktu riwayat. Waktu eksekusi pada sampel terakhir adalah 0,045 ms untuk sesi dan 0,100 ms untuk detail.

Proses aplikasi diuji pada workstation Windows dengan zona waktu Asia/Jakarta. Supabase Session Pooler terkonfigurasi di `ap-northeast-1` pada port 5432. Pembukaan koneksi pertama terukur 622,60 ms, termasuk koneksi jaringan, TLS, dan startup koneksi pooler yang tidak diukur terpisah. Setelah tersambung, pengambilan koneksi dari pool P50 0,04 ms dan `SELECT 1` P50 102,49 ms, P95 188,51 ms. Dua baris Supabase dalam tabel adalah uji biaya round-trip, tanpa sesi atau data akun. Log pengguna 1.989 ms mencatat 30 ms untuk Next.js dan 1.959 ms untuk kode aplikasi, namun tidak punya trace granular. Pengukuran mengonfirmasi biaya round-trip sebagai bottleneck. Status koneksi dan rincian latency dari request asli tetap tidak diketahui.

### Dialog dan cara menjalankan ulang

Dialog langsung merender nama, email, role, unit, dan metadata yang sudah tersedia. Skeleton memakai area riwayat yang tingginya tetap. Riwayat panjang bisa digulir di area tersebut. Saat riwayat gagal, snapshot tetap terbaca dan tombol **Coba lagi** memuat ulang riwayat. Respons 401, 403, dan 404 menyembunyikan snapshot yang tidak lagi tersedia. Cache in-memory berumur 20 detik, memuat maksimal 30 akun, dan melekat pada komponen Admin aktif. Perubahan akun mengosongkannya. Penutupan dialog membatalkan request aktif dan hasil request lama diabaikan. Prefetch saat membuka menu tidak diterapkan karena pembukaan menu juga melayani tindakan lain, sedangkan snapshot sudah bisa ditampilkan saat pengguna memilih detail.

Jalankan `powershell -ExecutionPolicy Bypass -File scripts/test-backend-local.ps1 -DetailPerformance` untuk menjalankan 25 request hangat serta `EXPLAIN (ANALYZE, BUFFERS)` pada query aktual di PostgreSQL lokal. Setelah `npm run build`, set `YUDISIUM_DETAIL_NEXT=start` untuk mengukur Next.js produksi. Pengujian Chrome opsional menerima jalur modul Playwright dari `YUDISIUM_DETAIL_PLAYWRIGHT` dan executable Chrome dari `YUDISIUM_DETAIL_CHROME`. Pada uji Chrome terakhir dengan API dan PostgreSQL lokal, identitas/riwayat muncul dalam 24,1/47,0 ms sejak klik. Saat cache segar, keduanya muncul dalam 25,7/27,2 ms, dengan satu request detail untuk dua kali pembukaan. Uji pembatalan menahan penerusan satu request di browser sampai dialog ditutup dan mengamati event request gagal. Skenario tersebut tidak digunakan sebagai sampel latensi.

Header `Server-Timing` development menampilkan `session`, `rbac`, `validate`, `detail_db`, `transform`, `serialize`, dan `route`. Header produksi tidak memuat pengukuran. Target P50 300 ms dan P95 500 ms belum diverifikasi untuk endpoint terautentikasi melalui Supabase. Jika jalur produksi juga melintasi region, penempatan server aplikasi dekat region database merupakan perubahan infrastruktur yang paling langsung untuk memangkas latensi jaringan.

Pada salinan development terisolasi dengan Webpack dingin, kompilasi route muncul pada log. Request pertama memerlukan 14,61 detik di sisi HTTP, dengan 70,40 ms di dalam Route Handler menurut `Server-Timing`. Ini menunjukkan biaya kompilasi dan startup pada pengujian dingin. Request pengguna yang dilaporkan mencatat hanya 30 ms untuk Next.js, sehingga sampel tersebut berbeda dari kompilasi pertama ini.

### Berkas dan verifikasi

| Bagian | Berkas |
| --- | --- |
| Route dan instrumentasi | `src/app/api/admin/users/detail/route.ts`, `src/server/auth/admin-users.ts`, `src/server/auth/require-session.ts` |
| Sesi dan koneksi | `src/server/auth/session.ts`, `src/server/auth/runtime.ts`, `src/server/db/index.ts`, `src/server/db/schema.ts` |
| Snapshot, cache, dan loading | `src/components/admin/account-detail-dialog.tsx`, `src/components/admin/users-table.tsx`, `DESIGN.md` |
| Benchmark dan hasil | `scripts/benchmark-account-detail.mjs`, `scripts/test-backend-local.ps1`, dokumen ini |

## Pengajuan Yudisium Lintas Unit di Portal Admin (#127)

### Skema dan migrasi

Migrasi `drizzle/0005_admin_application_monitoring.sql` menambahkan tiga tabel ber-RLS untuk pemantauan pengajuan lintas enam unit:

- `yudisium_periods`: daftar periode yudisium (`code` unik, `name`, `starts_at`, `ends_at`, `is_active`).
- `yudisium_applications`: satu pengajuan per mahasiswa per periode (`UNIQUE (student_id, period_id)`), mencatat `submitted_at` dan `completed_at`.
- `application_unit_reviews`: status aktif untuk masing-masing enam unit (`UNIQUE (application_id, unit)`), dengan `CHECK` status `menunggu`, `disetujui`, atau `ditolak`, catatan penolakan/verifikasi (`note`), pemeriksa (`reviewer_id`, `reviewer_name`), waktu keputusan (`decided_at`), serta waktu & jumlah pengiriman ulang (`resubmitted_at`, `revision_count`).

### Endpoint dan aturan status

- `GET /api/admin/applications`: khusus Admin (`401` bila anonim, `403` bila bukan Admin). Menyaring berdasarkan pencarian Nama atau NIM (`q`), periode (`periodId`), Program Studi (`studyProgramCode`), dan status keseluruhan (`status`: `menunggu`, `ditolak`, `lengkap`) dengan paginasi 20 baris per halaman.
- `GET /api/admin/applications/detail?applicationId=...`: khusus Admin (`404 ADMIN_APPLICATION_NOT_FOUND` bila tidak ditemukan). Mengembalikan ringkasan pengajuan, status **Menunggu / Disetujui / Ditolak** untuk seluruh 6 unit secara independen tanpa menunggu unit lain, catatan penolakan, serta `permissions` sesuai matriks RBAC.
- Pengajuan dinyatakan `lengkap` hanya setelah seluruh **6/6 unit** menyetujui (`deriveApplicationProgress` di `src/lib/admin-applications.ts`). Pengiriman ulang bagian yang ditolak (`applyRejectedUnitResubmission`) hanya mengembalikan status unit tersebut menjadi `menunggu` tanpa mengubah keputusan unit lain.

### Berkas utama

| Bagian | Berkas |
| --- | --- |
| Domain & aturan 6 unit | `src/lib/admin-applications.ts` |
| Skema & migrasi | `src/server/db/schema.ts`, `drizzle/0005_admin_application_monitoring.sql` |
| API & OpenAPI | `src/server/auth/admin-applications.ts`, `src/app/api/admin/applications/**`, `src/server/api/routes/auth-docs.ts`, `docs/backend/api-contract.yaml` |
| UI Dashboard Admin | `src/app/dashboard/admin/applications/page.tsx`, `src/components/admin/applications-table.tsx`, `src/components/admin/application-detail-dialog.tsx`, `src/components/dashboard/workspace-shell.tsx` |
| Pengujian | `tests/backend/application-status.test.ts`, `tests/backend/admin-application-cases.ts`, `tests/backend/auth.test.ts` |

## Riwayat Keputusan Verifikator di Dashboard Admin (#129)

### Skema append-only dan migrasi

Migrasi `drizzle/0006_application_verification_history.sql` menambahkan tabel `application_verification_events` (dengan RLS aktif) untuk menyimpan jejak audit append-only setiap keputusan verifikator dan pengajuan ulang mahasiswa:

- Kolom utama: `application_id` (FK cascade ke `yudisium_applications`), `unit` (6 unit verifikator), `event_type` (`approved`, `rejected`, `resubmitted`), `decision_status` (`disetujui`, `ditolak`, `menunggu`), `reason` (wajib terisi saat `rejected` melalui `CHECK` constraint), snapshot identitas pelaku (`actor_id`, `actor_name`, `actor_email`, `actor_role`), dan `created_at`.
- Indeks `(application_id, created_at)` dan `(application_id, unit, created_at)` mendukung pembacaan kronologis dan filter per unit.

### Layanan transaksi dan endpoint

- `src/server/yudisium/verification-history.ts`:
  - `recordVerifierDecision`: memastikan hanya akun Verifikator aktif sesuai `unit` (dan `verifierStudyProgramCode` yang cocok untuk `kaprodi`) yang berwenang mengambil keputusan; mewajibkan alasan non-kosong saat `ditolak`; memperbarui `application_unit_reviews`, menambahkan baris baru ke `application_verification_events`, dan menyinkronkan `yudisium_applications.completed_at`.
  - `recordStudentResubmission`: memastikan periode revisi terbuka (`requireOpenYudisiumPeriod`), mereset hanya unit berstatus `ditolak` menjadi `menunggu`, dan menambahkan peristiwa `resubmitted` tanpa mengubah catatan keputusan sebelumnya.
  - `listVerificationEvents`: membaca seluruh riwayat secara kronologis (`created_at ASC, id ASC`) dengan filter `unit` opsional.
- `GET /api/admin/applications/history?applicationId=...&unit=...`: endpoint read-only khusus Admin (`401` anonim, `403` non-Admin, `404 ADMIN_APPLICATION_NOT_FOUND`, `422` validasi query, header `Cache-Control: no-store`). Terdaftar di `src/server/api/routes/auth-docs.ts` (`/api/docs`) dan `docs/backend/api-contract.yaml`.
- UI `src/components/admin/application-history-section.tsx` terintegrasi pada `ApplicationDetailDialog` dengan filter unit (`WorkspaceCombobox`), timeline kronologis read-only, badge status berbasis token `light-dark(...)`, serta penanganan loading, empty state, dan error/retry.

`npm run typecheck`, `npm run lint -- --max-warnings 0`, dan `npm run build` lulus. Suite backend memakai PostgreSQL terisolasi dan lulus 28 tes, termasuk verifikasi email, akun beku, pencabutan sesi, otorisasi Admin, serta callback Google dengan fixture bertanda tangan. Chrome menjalankan build produksi terhadap database terisolasi dan memeriksa pemuatan identitas, pemuatan riwayat, cache, pembatalan request, dan lebar dialog pada viewport 390 px. Riwayat akses masih dikirim lengkap. Jika jumlah entri per akun tumbuh besar, ukur biaya payload sebelum memutuskan bentuk paginasi API.

## Persyaratan Yudisium per periode

- Admin mengelola daftar melalui `/dashboard/admin/requirements`. Satu penyimpanan mengganti daftar satu unit. Permintaan membawa versi periode (`expectedUpdatedAt`) agar dua perubahan yang berbarengan tidak saling menimpa. Periode aktif, sudah berakhir, atau sudah memiliki pengajuan dikunci.
- Migrasi `0007_yudisium_requirements` menambahkan daftar periode dan salinan pada pengajuan. Data lama mulai dengan daftar kosong karena riwayat persyaratan belum pernah disimpan. Layanan pengajuan menyalin daftar dalam transaksi yang sama dengan pengajuan dan memakai lock periode yang juga digunakan Admin. Revisi mempertahankan salinan yang tersimpan.
- Portal Mahasiswa menampilkan daftar periode terbuka serta salinan pengajuan miliknya. `StudentRequirementChecklist` adalah komponen yang dapat dipakai formulir FR-01. Portal Verifikator menampilkan salinan unitnya dengan pembatasan program studi untuk Kaprodi. Kedua daftar dipaginasi, maksimal 20 baris per respons, dan respons menggunakan `Cache-Control: no-store`.
- Daftar produksi diisi setelah disepakati dengan unit terkait. Migrasi tidak memasukkan persyaratan contoh ke database.
- Pengujian backend terisolasi memakai fixture #130 berisi 21 contoh dari enam unit. Periode yang sudah berakhir menguji daftar baca-saja dan unit kosong. Periode draf menguji penyuntingan. Fixture hanya menyisipkan periode uji dengan ID tetap dan melewati benturan tanpa perubahan.

## Ringkasan Beranda Admin

`GET /api/admin/dashboard` memeriksa sesi Admin dan mengembalikan respons privat dengan `Cache-Control: no-store`. Tanpa `periodId`, periode yang sedang menerima pengajuan dipilih berdasarkan tanggal mulai, tanggal pembuatan, lalu ID. Bila tidak ada periode buka, respons berisi periode kosong dan statistik nol.

Satu statement PostgreSQL menghitung statistik status pengajuan, antrean per unit, daftar perhatian, dan aktivitas untuk periode yang sama. Review yang belum dibuat dihitung sebagai menunggu. Daftar perhatian memuat maksimal 20 pengajuan tertua yang belum memiliki keputusan, revisi, maupun peristiwa verifikasi. Lama menunggu dihitung dalam hari penuh sejak pengajuan dikirim. Aktivitas memuat maksimal 10 entri terbaru dengan `applicationId` untuk tautan ke pemantauan pengajuan.

## Pengajuan Yudisium dan Unggah Berkas Mahasiswa (#139)

### Skema berkas dan migrasi

Migrasi `drizzle/0008_student_application_documents.sql` menambahkan dua tabel ber-RLS untuk menyimpan berkas persyaratan pengajuan Mahasiswa secara langsung dan konsisten di PostgreSQL:

- `application_documents`: metadata berkas per pengajuan dan item persyaratan (`application_id` FK cascade ke `yudisium_applications`, `unit`, `requirement_index`, `requirement_name`, `file_name`, `mime_type`, `size_bytes`, `uploaded_at`) dengan batas `CHECK` format (`application/pdf`, `image/jpeg`, `image/png`) dan ukuran maksimal `2 MB` (`2097152` byte) serta `UNIQUE (application_id, unit, requirement_index)`.
- `application_document_contents`: konten biner `bytea` terpisah dengan FK cascade ke `application_documents` agar kueri daftar/ringkasan pengajuan tetap ringan tanpa membaca payload biner.

### Endpoint, validasi, dan RBAC

- `GET /api/students/me/application`: khusus Mahasiswa profil lengkap (`401` anonim, `403` non-Mahasiswa atau belum onboarding). Mengembalikan periode terbuka (`openPeriods`), penanda `alreadySubmitted`, progres 6 unit, dan metadata berkas pengajuan. Untuk Beranda, respons juga berisi `upcomingPeriod` (periode terjadwal terdekat), `closedDrafts` (draf di periode yang tidak terbuka), dan `activities` per pengajuan (paling banyak 50 keputusan atau pengiriman ulang terakhir, tanpa identitas Verifikator).
- `POST /api/students/me/application`: menerima `multipart/form-data` berisi `periodId`. Berkas diambil dari draf, dan field `file:<unit>:<index>` bersifat opsional untuk menggantikan draf pada item yang sama. Handler memeriksa CSRF `Origin`, kelengkapan item terhadap `requirementsSnapshot` periode aktif, batas 2 MB, serta *magic bytes* berkas. Menolak periode tutup (`409 YUDISIUM_PERIOD_CLOSED`) dan pengajuan ganda pada periode sama (`409 YUDISIUM_APPLICATION_EXISTS`).
- `GET /api/documents/[documentId]`: mengembalikan berkas biner dengan `Cache-Control: no-store` dan `X-Content-Type-Options: nosniff` menggunakan guard `canAccessDocument` (hanya pemilik Mahasiswa, Verifikator unit/Prodi terkait, atau Admin; `403` untuk pihak lain).
- UI Portal Mahasiswa (`src/components/dashboard/student-application-workspace.tsx` pada `src/app/dashboard/mahasiswa/pengajuan/page.tsx`) menyajikan formulir unggah berkas per 6 unit, status periode tutup, dialog konfirmasi kirim, serta ringkasan status 6 unit dan tautan berkas tersimpan.

### Beranda Mahasiswa

`/dashboard/mahasiswa` menampilkan satu langkah berikutnya. Penentunya `studentNextStep` di `src/lib/student-home.ts`, dan kondisi pertama yang cocok dipakai:

1. `perbaiki`: ada penolakan dan periodenya terbuka.
2. `menunggu`: masih ada unit yang memeriksa, tanpa penolakan.
3. `selesai`: enam unit menyetujui. Mahasiswa tidak diarahkan ke periode baru.
4. `kirim`, `lanjutkan`, atau `mulai`: ada periode terbuka yang belum diajukan. Periode dengan draf terbanyak didahulukan, lalu tenggat terdekat.
5. `perbaikan-ditutup`: ada penolakan, tetapi periodenya sudah ditutup.
6. `tanpa-periode`: tidak ada yang bisa dilakukan. Jadwal berikutnya tampil bila ada.

Status keseluruhan tetap berasal dari `deriveApplicationProgress`, sama dengan halaman Pengajuan dan portal Admin. Sisa hari mengikuti tanggal WIB, sedangkan lama menunggu dihitung dalam hari penuh seperti antrean Verifikator. Data dimuat ulang saat Mahasiswa kembali ke tab.

Peringatan batas waktu ditentukan `urgentDeadline`: langkahnya `perbaiki`, `kirim`, `lanjutkan`, atau `mulai`, dan tersisa paling lama tiga hari menurut tanggal WIB. Saat waktunya habis, data dimuat ulang satu kali. Alasan penolakan disusun `studentRejections` dari data yang sudah ada di respons, dengan berkas yang belum diganti di urutan atas.

Empat tahap di card utama berasal dari `studentStages`: Unggah Berkas, Kirim Pengajuan, Pemeriksaan Unit, dan Semua Setuju. Progres per unit memakai status yang sama dengan halaman Pengajuan. Daftar berkas draf disusun `fileChecklist`, dengan berkas yang belum diunggah di urutan atas.

### Draf berkas

Migrasi `drizzle/0011_application_draft_documents.sql` menambahkan `application_draft_documents`: satu berkas per Mahasiswa, periode, dan item persyaratan, disimpan sebelum pengajuan dikirim.

- `PUT /api/students/me/drafts` menyimpan satu berkas (`periodId`, `slot` = `<unit>:<index>`, `file`). Pemeriksaannya sama dengan pengajuan. Unggahan baru menggantikan draf lama dan mendapat ID baru. Batasnya 120 permintaan per 5 menit.
- `GET` dan `DELETE /api/students/me/drafts/[draftId]` hanya untuk pemilik. Verifikator dan Admin baru melihat berkas setelah pengajuan dikirim.
- Pengiriman menyalin draf ke `application_documents` lalu menghapusnya dalam satu transaksi.
- Bila Admin mengganti nama persyaratan, draf lama pada item itu tidak dihitung lagi dan Mahasiswa perlu mengunggah ulang.
- `npm run auth:cleanup` menghapus draf yang periodenya berakhir lebih dari 30 hari lalu.

Di client, `src/lib/draft-uploader.ts` mengatur antrean (tiga unggahan bersamaan), progres, dan retry per berkas. Berkas yang putus dikirim ulang dari awal karena ukurannya paling besar 2 MB. Berkas lain yang sudah tersimpan tidak ikut diulang.

### Checklist Verifikator

`GET /api/verifiers/yudisium-requirements/detail?applicationId=…&unit=…` hanya menerima unit penugasan sesuai sesi. Kaprodi juga dibatasi ke Program Studi penugasannya. Checklist mengambil snapshot saat pengajuan dikirim dan memasangkan metadata berkas berdasarkan indeks item, dengan nilai `null` untuk item tanpa berkas. Konten biner dibaca setelah otorisasi melalui endpoint dokumen yang sama. Gunakan `?download=1` untuk respons berformat lampiran.

`waitingDays` dihitung dalam hari penuh dari pengiriman atau pengajuan ulang terakhir untuk unit tersebut, dengan minimum nol. Setelah unit memberi keputusan, durasi menjadi nol dan `statusTindakan` menjadi `sudah_diverifikasi`. Pengiriman menginisialisasi enam review, metadata dan isi berkas dalam satu transaksi. Batas unik yang sudah ada mencegah pengajuan ganda dan duplikasi item berkas.
