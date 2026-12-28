# Verifikasi Google OAuth dan Account Linking

## Alur final

Sign In Google mencari akun dari `sub` yang sudah terhubung. Jika belum terhubung dan email cocok dengan akun lokal, callback mengembalikan `ACCOUNT_LINK_REQUIRED`. Pengguna masuk dengan password, lalu mengirim password lagi ke `POST /api/auth/google/link` sebagai bukti ulang. Tidak ada penautan otomatis berdasarkan email.

Parent AC 8 menyatakan penautan saat email Google terverifikasi cocok dengan akun yang sudah terdaftar, tanpa merinci bukti kepemilikan akun lokal. Sub-issue mensyaratkan penolakan bila kepemilikan akun lama belum terbukti. ADR 0006 menetapkan bahwa kecocokan email memulai alur linking dan penautan memerlukan autentikasi lokal, verifikasi ulang password, dan consent Google dalam transaksi yang terikat sesi. Aturan ini berlaku untuk Mahasiswa, Admin, dan Verifikator. Reviewer perlu mengonfirmasi interpretasi AC 8 ini. [ADR 0006](adr/0006-account-linking.md)

Callback membawa state dan cookie transaksi dari browser yang memulai OAuth. Backend mengonsumsi state sekali, memeriksa sesi pemrakarsa untuk semua hasil callback linking, lalu memvalidasi ID token jika Google mengembalikan kode. Transaksi database mengunci baris yang diperlukan dan memeriksa kembali sesi serta email lokal sebelum menulis relasi Google. Relasi mempunyai constraint unik per identitas provider dan per akun. Linking mempertahankan akun, role, unit, profil dan sesi pemrakarsa. Sign In Google berikutnya menerbitkan sesi baru dan mencabut sesi lama pada browser itu.

## Persiapan uji dengan Google

1. Buat OAuth client jenis **Web application** khusus pengujian di Google Auth Platform. Di pengaturan audience, tambahkan akun Google khusus uji ke daftar test users bila aplikasi memakai mode Testing.
2. Daftarkan redirect URI tepat `http://localhost:3000/api/auth/callback/google`.
3. Isi `.env.local` dengan `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_ORIGIN=http://localhost:3000`, dan `AUTH_SECRET` acak minimal 32 byte. File ini diabaikan Git. Simpan rahasia di file lokal atau pengelola rahasia.
4. Untuk skenario Admin dan Verifikator, isi `AUTH_STAFF_SECRET_FILE` dengan path file provisioning khusus uji seperti dijelaskan di [panduan implementasi](implementation.md#provisioning). Email akun staf yang diuji harus sama dengan email akun Google khusus uji. Untuk onboarding, pilih kode dari `GET /api/students/study-programs`, misalnya `IF`.
5. Pada Windows, jalankan perintah berikut. Mode ini membuat cluster PostgreSQL baru di loopback, memvalidasi database kosong, menerapkan migration, dan menjalankan hasil build Next.js di port 3000. Runner mengabaikan `DATABASE_URL` dari konfigurasi aplikasi untuk mode uji ini. Gunakan `Ctrl+C` untuk menutup server dan membersihkan cluster.

   ```powershell
   npm run build
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/test-backend-local.ps1 -GoogleLive
   ```

[Dokumentasi Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)

## Pengujian browser

Gunakan browser dan akun Google khusus uji. Buka `http://localhost:3000/api/docs`. Jalankan operasi aplikasi dari origin yang sama agar browser mengirim Origin dan cookie secara otomatis. Saat membutuhkan navigasi OAuth, buka `data.authorizationUrl` di browser yang sama. Gunakan panel Network untuk melihat status callback dan header Location. Tujuan navigasi seperti `/onboarding` dapat belum memiliki UI sehingga status **303 callback** dan respons API sesudahnya menjadi bukti backend. Saat merekam bukti, tutup nilai cookie, path query callback mentah, dan isi formulir kredensial.

Setiap percobaan dimulai dengan `POST /api/auth/google/authorize` dan body `{}`. Buka URL yang baru dikembalikan dalam profil browser yang sama dan selesaikan consent sebelum transaksi berakhir. Setelah callback, buka `GET /api/auth/me` dari Scalar di profil yang sama untuk memeriksa sesi, role, dan `profileComplete`. Untuk transaksi yang gagal, catat waktu dan event backend dengan `requestId`, `stage`, `reason`, dan status HTTP Google jika tersedia.

| Skenario | Langkah dan bukti yang dicatat |
|---|---|
| Mahasiswa baru | Mulai `POST /api/auth/google/authorize` dengan `{}` dan lakukan consent. Callback `303 /onboarding`. `GET /api/auth/me` menunjukkan `mahasiswa` dan profil belum lengkap. Isi `PUT /api/students/me/profile` dengan nama, NIM unik dan kode prodi uji. Verifikasi `200` serta `profileComplete: true` dari `/api/auth/me`. |
| Akun lokal | Daftarkan email Google uji yang belum tertaut melalui Sign Up. Mulai Google dan catat `ACCOUNT_LINK_REQUIRED`. Masuk lokal, jalankan `POST /api/auth/google/link` dengan password akun itu, ulang consent, dan catat `303 /dashboard/settings?bagian=tautan&status=linked`. Cek `/api/auth/me` dengan sesi pemrakarsa. Lakukan Logout dan masuk melalui Google kembali. Cocokkan ID akun. |
| Admin | Gunakan akun Admin hasil provisioning. Jalankan alur akun lokal, lalu pastikan ID sama, `role: admin`, `verifierUnit: null`, dan `nextPath: /dashboard/admin` dari sesi Google baru. |
| Verifikator | Mulai dengan akun yang diprovisioning. Periksa `ACCOUNT_LINK_REQUIRED`, tolak password yang keliru, lalu ulangi linking dengan password lokal yang benar. Setelah Google Sign In, cocokkan ID, role, unit, dan nextPath dengan akun yang diprovisioning. Cakupan lintas unit diperiksa pada policy server karena endpoint berkas belum tersedia dalam sub-issue ini. |
| Kegagalan | Batalkan consent dan periksa `OAUTH_CANCELLED` pada transaksi yang sah. Gunakan state salah atau tunggu lebih dari sepuluh menit dan pastikan callback ditolak dengan `400 INVALID_OAUTH_STATE`. Kondisi klaim email belum terverifikasi, signature/issuer/audience/nonce salah, dan penolakan pertukaran kode bisa diuji secara deterministik dengan fixture. Klaim email belum terverifikasi baru bisa dinilai live jika Google memang mengembalikannya. |

## Matriks bukti

| Pemeriksaan | Bukti lokal yang dapat diulang | Bukti Google sungguhan |
|---|---|---|
| Mahasiswa Google baru dan onboarding | Fixture Google bertanda tangan, `/me`, onboarding dan profil tersimpan di PostgreSQL uji | Consent Google menghasilkan `GOOGLE_SIGNED_IN` dan redirect ke `/onboarding`. `/me` dan pengisian profil melalui Scalar mengembalikan `200`. Respons pengisian profil menunjukkan `profileComplete: true` dan `nextPath: /dashboard/mahasiswa`. |
| Email lokal cocok, password salah, linking dan login ulang | Fixture memeriksa `ACCOUNT_LINK_REQUIRED`, penolakan password salah, linking, logout, login Google baru, ID sama, dan jumlah baris akun dan relasi Google | Penguji melaporkan `ACCOUNT_LINK_REQUIRED`, Sign In lokal `200`, redirect `/dashboard/settings?bagian=tautan&status=linked`, dan login ulang Google dengan `/me` `200` serta ID yang sama. Audit server mengonfirmasi ID akun yang sama pada `GOOGLE_LINKED` dan `GOOGLE_SIGNED_IN`. |
| Admin dan enam unit Verifikator | Fixture memeriksa ID, role, unit, tujuan dashboard, satu akun per email, satu relasi per sub Google, dan token provider kosong setelah login ulang. Policy RBAC memeriksa isolasi semua unit. | Belum diuji melalui Google sungguhan. Akun Google khusus uji staf belum tersedia. |
| Replay, identity conflict, expiry dan logout di tengah callback | Fixture memeriksa state hanya sekali, kunci unik, validasi transaksi dan invalidasi sesi | Menunggu pengujian browser untuk skenario yang dapat dipicu melalui Google |
| Kredensial tidak tersedia dan proteksi callback | Smoke HTTP pada hasil build dengan Google dinonaktifkan. Periksa `503`, callback invalid dan OpenAPI/Scalar | Tidak berlaku untuk smoke ini |

## Hasil eksekusi dan temuan

- Regresi backend di PostgreSQL sementara: **21 lulus, 0 gagal**. Migration diterapkan dua kali. Suite memvalidasi respons terhadap kontrak YAML dan mencakup signup, login, sesi, onboarding, logout, RBAC enam unit, audit tanpa data mentah, dan batas waktu ID token Google.
- Smoke HTTP Next.js hasil build: **lulus** untuk alur lokal, status OAuth saat tidak ada client, callback invalid, OpenAPI 3.1 dan UI Scalar. Putaran pertama menemukan Hono gagal mengakses metode ekstensi pada Zod milik handler ketika dibundel. Metadata kini memakai skema input Zod langsung dan smoke HTTP memastikan perbaikannya.
- TypeScript, ESLint dan build Next.js: **lulus**. Audit npm dan Bun: **0 temuan**.
- Pengujian logger development: **lulus**. Query callback OAuth disembunyikan, dan request biasa tetap tercatat. Redaksi URL callback pada access log reverse proxy perlu mengikuti kebijakan lingkungan masing-masing.
- Pemeriksaan dengan konfigurasi Google Client sungguhan: **preflight lulus**. Server Next.js aktif di localhost dengan PostgreSQL sementara. Endpoint authorize mengembalikan 200 dengan redirect URI yang sesuai, PKCE S256, dan cookie state HttpOnly. Permintaan authorization ke Google mengembalikan 302 menuju halaman masuk. Callback tanpa state ditolak dengan 400.
- Percobaan consent browser menghasilkan `303 /sign-in?authError=OAUTH_FAILED`. Log saat itu hanya memuat event dan `requestId`. Callback sudah lolos pemeriksaan transaksi sebelum masuk ke cabang kegagalan tersebut.
- Probe melalui Next.js dengan kode sintetis mencapai endpoint token Google dan mendapatkan `400 invalid_grant`. Penggunaan ulang transaksi yang sama ditolak dengan `400 INVALID_OAUTH_STATE`. Probe terpisah menggunakan secret yang sengaja dibuat salah memperoleh `401 invalid_client`. Endpoint JWKS Google mengembalikan `200`.
- Percobaan browser dengan audit baru mencatat `id_token_validation` dan `invalid_claim_iat` setelah penukaran kode berhasil. Header waktu dari tiga respons token Google menunjukkan waktu Google sekitar 0,5–2,0 detik di depan host lokal. Fixture bertanda tangan dengan `iat` tiga detik di depan mereproduksi penolakan dari verifier lama.
- Verifier kini menerima `iat` paling banyak tiga detik di depan jam host. Batas umur token satu jam tetap diperiksa. `exp` dan `nbf` diperiksa dengan batas waktu biasa oleh `jose`. [OpenID Connect Core, validasi ID token](https://openid.net/specs/openid-connect-core-1_0.html#IDTokenValidation)
- Setelah perbaikan, pengujian ulang melalui Scalar dan consent Google menghasilkan audit `GOOGLE_SIGNED_IN` dengan request ID `c5bde399-9d31-48b2-85e0-b201fdafbe82`. Event dicatat setelah backend menyimpan akun dan menerbitkan sesi di PostgreSQL uji. Penguji mengonfirmasi redirect ke `/onboarding` dan `GET /api/auth/me` merespons `200` dalam browser yang sama.
- Kecocokan ID pada uji live diperiksa dari laporan penguji dan audit server. Hitung langsung baris `users` dan `auth_accounts` dilakukan pada PostgreSQL fixture. Constraint unik menjaga email dan pasangan provider/subject pada skema yang dipakai kedua mode.

### Membaca audit callback

| `stage` | Peristiwa yang dicatat |
| --- | --- |
| `authorization_response` | Google mengembalikan `error` melalui callback. Nilai di luar daftar kode OAuth dicatat sebagai `unknown_provider_error`. |
| `token_exchange` | Permintaan token gagal, melewati batas waktu, ditolak oleh Google, atau responsnya tidak memuat ID token yang valid secara struktur. |
| `id_token_validation` | Verifikasi kunci, signature, atau klaim gagal. Contohnya `jwks_timeout`, `invalid_claim_aud`, atau `nonce_mismatch`. |

`INVALID_OAUTH_STATE`, `GOOGLE_EMAIL_UNVERIFIED`, `ACCOUNT_LINK_REQUIRED`, dan `GOOGLE_SIGNED_IN` tetap dicatat sebagai event tersendiri. Satu percobaan dapat dilacak dengan `requestId`. Audit tidak menulis data permintaan atau isi respons mentah Google.

