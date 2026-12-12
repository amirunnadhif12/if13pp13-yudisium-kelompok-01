# Autentikasi dan sesi

Kontrak HTTP, tujuan callback, skema input, dan kode error yang dipakai frontend ada di [OpenAPI](api-contract.yaml). Aturan pemilihan dashboard ada di [RBAC](rbac-matrix.md).

## Sign Up dan Sign In lokal

1. Sign Up menerima nama, email, dan password. Backend memangkas spasi tepi pada nama dan menormalisasi email. Password baru boleh berisi spasi biasa di tengah. Spasi di awal atau akhir ditolak. Password dipakai persis seperti dikirim dan divalidasi sebelum hashing. Batas panjang ditetapkan oleh OpenAPI.
2. Backend membuat user Mahasiswa tanpa unit dan metode kredensial dengan hash dalam satu transaksi. Benturan email mengembalikan `EMAIL_ALREADY_REGISTERED`, termasuk untuk akun yang awalnya dibuat dari Google. Akun publik baru belum dapat masuk. Sign Up mengirim kode enam digit lewat SMTP dan mengembalikan cookie verifikasi yang berlaku 30 menit. Jika pengiriman gagal setelah akun dibuat, `codeSent: false` memungkinkan pengguna meminta kode baru.
3. `/verify-email` menerima kode yang berlaku lima menit. Better Auth menyimpan HMAC kode, membatasi lima percobaan, dan mengonsumsi kode saat berhasil. Pengiriman ulang mengganti kode sebelumnya dan dibatasi tiga kali per akun per jendela lima menit. Setelah email diverifikasi, browser kembali ke Sign In dan pengguna masuk dengan kredensialnya.
4. Sign In memberi pesan umum bila kredensial salah. Kredensial benar untuk akun baru yang masih tertunda menghasilkan `403 EMAIL_VERIFICATION_REQUIRED` dan memperbarui cookie verifikasi. Akun lama dan staf provisioned tetap menggunakan alur yang sudah berlaku.
5. Akun OAuth saja tidak memiliki hash password. Penambahan metode password untuk akun tersebut memerlukan aturan terpisah.

## Google OpenID Connect

1. Endpoint authorize membuat transaksi mode login dengan TTL **10 menit**, state acak sekali pakai, nonce OIDC, PKCE S256, serta cookie yang mengikat transaksi ke browser. Lingkungan produksi memakai HTTPS. Scope `openid email profile`.
2. Browser diarahkan ke Google. URI redirect untuk setiap lingkungan didaftarkan persis sebagai `<origin>/api/auth/callback/google`. Server membentuk target dari konfigurasi tepercaya.
3. Callback memeriksa bentuk query, expiry dan binding state, lalu mengonsumsinya secara atomik. Server menukar authorization code dengan verifier dan redirect URI yang sama.
4. Pustaka yang terverifikasi memeriksa signature dan kunci Google, issuer yang diizinkan, audience client aplikasi, expiry, nonce, dan sub yang valid. Bila token memiliki beberapa audience, periksa authorized party sesuai OIDC. Backend mensyaratkan `email_verified === true` dan email valid sebelum melakukan perubahan permanen. ID token untuk provider lain dan jalur sign-in dengan ID token dari browser ditolak melalui permukaan API aplikasi.
5. Pencarian pertama menggunakan pasangan `google` dan `sub`. Role dan unit diambil dari akun lokal. Email Google yang berubah tidak mengganti email lokal atau memindahkan identitas. Backend mencocokkan email kanonis hanya untuk provisioning konflik akun baru atau linking eksplisit. Kebijakan ini berlaku tanpa pembatasan domain kampus.
6. Simpan identitas kanonis yang dibutuhkan login berikutnya. Token Google tidak diteruskan ke browser, disimpan untuk pemanggilan API Google, atau dicatat di log. Redirect lokal menghilangkan kode OAuth dari URL navigasi berikutnya, dengan `Referrer-Policy: no-referrer`.

## Account Linking

Untuk akun lama yang emailnya cocok, tampilan Sign In menjelaskan cara masuk dengan metode lokal lalu menautkan Google. Pengguna membuka alur linking dari sesi yang aktif dan membuktikan kembali password lokal. Backend mengikat transaksi mode linking ke user, sesi, browser, dan provider Google. Callback harus menemukan sesi pemrakarsa yang sama dan masih aktif, serta email Google terverifikasi yang cocok dengan email kanonis akun. Pemeriksaan ini berlaku untuk ketiga role.

| Kasus | Tindakan server |
|---|---|
| Login Google dengan sub dan email baru | Buat user Mahasiswa dan akun Google secara atomik. Terbitkan sesi, arahkan ke onboarding. |
| Login Google dengan sub dikenal | Masuk sebagai user terhubung. Arahkan berdasarkan role, unit, dan kelengkapan profil saat ini. |
| Login Google dengan email lokal cocok dan sub baru | Arahkan dengan `ACCOUNT_LINK_REQUIRED` bila akun belum punya Google. Akun dengan Google lain memperoleh `GOOGLE_ACCOUNT_CONFLICT`. Jangan buat akun atau sesi baru pada cabang ini. |
| Linking pertama bagi Mahasiswa, Verifikator, atau Admin | Verifikasi ulang password dan konfirmasi Google. Tulis tautan akun setelah semua pemeriksaan lulus. Pertahankan role, unit, email lokal, dan profil. Sesi pemrakarsa tetap aktif. |
| Google email belum terverifikasi | `GOOGLE_EMAIL_UNVERIFIED` sebelum mutasi identitas atau sesi. |
| Email berbeda, Google lain sudah tertaut, atau sub terikat ke user lain | `GOOGLE_ACCOUNT_CONFLICT`. Pertahankan relasi lama. Repetisi transaksi terpisah yang sah dengan tautan yang benar-benar sama dapat diperlakukan idempoten saat terjadi balapan. |
| User membatalkan consent | `OAUTH_CANCELLED` setelah pemeriksaan state. Pengguna memulai transaksi baru bila ingin mencoba lagi. |
| State invalid, habis, dipakai ulang, atau mengacu browser berbeda | `400 INVALID_OAUTH_STATE`. |
| Sesi pemrakarsa linking habis atau berpindah | `LINK_SESSION_EXPIRED`. Minta pengguna masuk dan mulai lagi. Jika penyedia atau transaksi gagal, ikuti kode kegagalan dari OpenAPI. |

Penautan otomatis dimatikan. Opsi verifikasi email bawaan Better Auth dapat menolak sesi setelah akun dibuat, sehingga pemeriksaan klaim Google harus ditempatkan sebelum mutasi. Pemilihan versi adapter harus memastikan kait validasi, dukungan nonce, penyimpanan state, transaksi, dan pemblokiran endpoint bawaan. Lihat [ADR autentikasi](adr/0004-authentication-strategy.md).

## Onboarding Mahasiswa

Mahasiswa dari kedua jalur mengisi **nama**, **NIM**, dan **Program Studi** sebelum mengajukan berkas. UI dapat mengisi awal nama dari akun aktif. Simpan ketiga nilai dalam satu perubahan atomik. Tolak nama kosong setelah trim dan periksa Program Studi terhadap katalog. Perubahan mandiri setelah profil lengkap ditolak. Status profil diturunkan menurut [desain database](database-design.md#transaksi-dan-derivasi).

NIM disimpan sebagai teks dan harus berisi tepat 10 digit ASCII. Tiga digit pertama harus cocok dengan Program Studi dan digit keenam harus `1` untuk S1. Dua digit angkatan dan empat digit nomor urut tetap menerima angka sesuai posisi masing-masing. Aturan ini berlaku saat pengisian profil baru. [Pemetaan kode NIM](../../src/lib/student-nim.ts) · [Bukti prefiks Manajemen dari UISI](https://dirmawa.uisi.ac.id/wp-content/uploads/2024/02/Surat-Keterangan-Penerimaan-Mahasiswa-MAGENTA-MSIB-dan-Magang-Industri-Bersertifikat-Februari-2024.pdf#page=2)

## Lupa kata sandi

Form Sign Up dan reset menilai pola kata sandi di browser dengan zxcvbn. Skor tampil
sebagai saran. Backend menolak kecocokan penuh dengan daftar kata sandi umum
`passwords-common` dari paket zxcvbn-ts dan beberapa kata sandi yang mudah ditebak
untuk SIYudisium. Pemeriksaan daftar mengabaikan kapitalisasi, tetapi server menyimpan
hash dari kata sandi persis seperti yang dikirim. Daftar ini bersifat lokal dan
tidak mencakup setiap kata sandi yang pernah bocor. Validasi baru memakai `422`
pada field `password` untuk Sign Up dan reset. Penolakan tidak menghabiskan token reset.

Pengguna membuka **Lupa kata sandi?** dari halaman masuk dan memasukkan email.
`POST /api/auth/password/request-reset` menerima permintaan dengan respons `202`
yang sama untuk email yang memenuhi syarat maupun yang tidak. Akun perlu memiliki
kata sandi lokal dan email terverifikasi. Alamat Gmail yang didaftarkan menggunakan
Email & Password mengikuti aturan reset yang sama dengan domain lain. Akun yang hanya
memiliki metode Google masuk dan memulihkan akses melalui Google. Akun yang memiliki
kedua metode dapat mengatur ulang kata sandi lokal melalui SIYudisium.
Untuk akun staf atau akun lama yang emailnya belum terverifikasi, pemulihan tetap melalui operator.

Email memakai `AUTH_SMTP_URL` dan `AUTH_SMTP_FROM` yang sama dengan verifikasi
pendaftaran. `AUTH_ORIGIN` menentukan domain tautan. Token ada pada fragmen
`/reset-password#token=…` dan dikirim ke API hanya saat pengguna menyimpan kata sandi.
Tautan berlaku 30 menit dan permintaan baru menggantikan tautan lama.
Server menyimpan digest token di tabel verifikasi yang sudah digunakan aplikasi.

Setiap alamat email dapat meminta satu tautan per lima menit. Jeda dihitung dari
permintaan terakhir yang diterima dan berlaku untuk semua alamat, termasuk akun Google
dan alamat yang belum terdaftar. Permintaan selama jeda mengembalikan `429` dengan
`Retry-After` dalam detik. Permintaan yang ditolak tidak memperpanjang jeda atau
mengganti tautan aktif. Jeda tetap berlaku jika SMTP gagal setelah permintaan diterima.

Pengiriman kode verifikasi memiliki jeda dua menit. Kode awal dari Sign Up dihitung.
Kuota kode dan reset dihitung terpisah. Setelah lima permintaan yang diterima,
pengiriman berikutnya baru tersedia delapan jam setelah permintaan kelima.
Kuota juga dimulai ulang setelah delapan jam tanpa permintaan yang diterima.
Jika sesi verifikasi berakhir, masuk kembali dengan Email & Password untuk membuka form verifikasi.

`POST /api/auth/password/reset` memakai aturan kata sandi Sign Up. Konsumsi token,
pembaruan hash kata sandi, dan pencabutan sesi berlangsung dalam satu transaksi.
Pengguna kemudian masuk kembali dengan kata sandi baru. Jika pengiriman SMTP gagal
setelah permintaan diterima, cari event `PASSWORD_RESET_DELIVERY_FAILED` di log server.

## Provisioning staf

Jalur internal menyiapkan email kanonis, role, dan unit sesuai penugasan. Provisioning awal menghadirkan kredensial lokal untuk membuktikan kepemilikan saat menautkan Google. Sampaikan kredensial melalui kanal aman dan rekam provisioning tanpa menyimpan password awal di source, seeder, atau log. Jika email sudah terdaftar, tahan operasi untuk review operator. Mekanisme rotasi kredensial awal dan recovery masih membutuhkan keputusan operasional.

## Siklus sesi

| Tahap | Aturan |
|---|---|
| Penerbitan | Token acak baru pada login. Jika browser membawa sesi aktif sebelumnya, ganti dan cabut sesi browser itu sebelum memberikan cookie baru. Sesi browser/perangkat lain tetap berlaku. |
| Penyimpanan | Baris di PostgreSQL dengan user dan expiry. Gunakan cookie produksi `__Host-yudisium_session`, `Path=/`, tanpa Domain, `HttpOnly`, `Secure`, `SameSite=Lax`. HTTP localhost hanya memakai nama `yudisium_session`. Cookie pengikat transaksi OAuth juga dibatasi ke host, berumur pendek, dan memiliki atribut keamanan yang sesuai. |
| Validasi | Setiap request terlindungi membaca sesi dan user terkini dari database. Expiry **8 jam tetap**, tanpa refresh otomatis atau cache sesi di cookie. DTO privat menggunakan `Cache-Control: no-store`. |
| Logout | Periksa origin, cabut sesi pemanggil di database, lalu kedaluwarsakan cookie produksi atau lokal sesuai nama dan path penerbitan. Replay token lama harus gagal setelah pencabutan. Respons 503 berarti pencabutan belum dapat dipastikan. |
| Perubahan akses | Bila alur perubahan role/unit atau penonaktifan akun disetujui, cabut semua sesi user dalam transaksi perubahan akses. |

[Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) · [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html) · [Better Auth OAuth](https://better-auth.com/docs/concepts/oauth) · [Better Auth Sessions](https://better-auth.com/docs/concepts/session-management)
