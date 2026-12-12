# Desain keamanan

Tingkat awal bersifat kualitatif. Nilai Kritis dipakai untuk pengambilalihan akun staf atau perubahan hak akses. Validasi runtime mengikuti implementasi.

| Ancaman | Skenario dan dampak | Risiko awal | Kontrol yang diperlukan | Penanggung jawab |
|---|---|---|---|---|
| Broken access control dan IDOR | Pengguna memilih resource milik orang atau unit lain. Berkas bisa terbaca atau status berubah. | Tinggi | Query list/detail/mutasi terikat pemilik, unit, assignment Program Studi Kaprodi, serta state resource. Deny by default. | Policy dan akses data |
| Privilege escalation | Input registrasi, payload OAuth, atau perintah perubahan akun memberi role staf. | Kritis | Role publik ditetapkan server. Input berlebih ditolak. Provisioning internal dan perubahan hak tercatat. | Auth service dan operator |
| Linking tidak aman | Akun email cocok digabung tanpa bukti, atau provider subject dipindahkan. Akses akun lama berpindah. | Kritis untuk staf | Autentikasi ulang, binding sesi, email Google verified, constraint provider subject, dan transaksi. | Auth service dan database |
| Authentication failures dan brute force | Percobaan password berulang atau respons berbeda membuka status kredensial. | Tinggi | Rate limit login per akun dan sumber, Sign Up dan OAuth juga dibatasi. Pesan login umum. Respons email duplikat merupakan keputusan AC P10 dengan risiko enumerasi yang tercatat. | Route Handler dan auth service |
| Cryptographic failures | Paparan credential store memberi kesempatan menebak password. | Tinggi | Hash tersalt dengan fungsi yang didukung library, pilih Argon2id atau scrypt setelah validasi konfigurasi sesuai OWASP. TLS dan hak minimum database. | Auth service dan operasi |
| Session hijacking atau fixation | Sesi curian atau sesi lama dapat dipakai sebagai user. | Tinggi | Token acak baru saat login, cookie terproteksi, expiry tetap, pencabutan database, dan no-store. | Session service dan hosting |
| CSRF | Browser korban mengirim operasi autentikasi atau perubahan profil dari origin lain. | Tinggi | Origin persis, media type JSON, kebijakan CORS sesuai origin, SameSite dan state OAuth yang terikat browser untuk callback. | Route Handler dan OAuth adapter |
| OAuth misconfiguration | Callback atau token tidak sesuai transaksi diproses dan dapat menautkan akun salah. | Tinggi | Redirect URI persis, PKCE S256, state sekali pakai, nonce, issuer, audience, expiry, signature, sub, dan email verified. | Auth service dan konfigurasi Google |
| Injection | Input diinterpretasikan sebagai kueri atau perintah. Data dapat terbaca atau berubah. | Tinggi | Parameter kueri, validasi dan allowlist field, serta role database minimum. | Akses data |
| XSS | Nama profil atau isi lain diperlakukan sebagai markup. Aksi atau data pengguna bisa terekspos. | Tinggi | Render sebagai teks, encoding output, CSP sesuai deployment, hindari markup mentah. | Frontend dan hosting |
| Security misconfiguration dan pencatatan | Caching data personal, debug log, atau endpoint bawaan mengekspos data. | Tinggi | No-store, allowlist rute, log terstruktur tanpa nilai rahasia, dan konfigurasi terpisah per lingkungan. | Backend dan operasi |
| Klaim NIM pihak lain | NIM asli dikaitkan dengan pengguna yang salah. Identitas pengajuan keliru. | Tinggi untuk data nyata | Daftar prodi disetujui, bukti kepemilikan NIM dari sumber akademik, dan koreksi yang diaudit. | Pemilik data akademik dan backend |

## Peristiwa yang perlu tercatat

Catat tipe peristiwa dan ID request untuk registrasi, login gagal/berhasil, pembatasan percobaan, linking, provisioning, pencabutan sesi, dan penolakan akses sensitif. Simpan ID akun atau operator seperlunya. Keluarkan password, hash, cookie sesi, nonce, state, kode OAuth, token OAuth, dan isi berkas dari log. Batasi akses log dan tetapkan retensi sebelum produksi.

## Skenario penerimaan untuk implementasi

- Sign Up publik menolak role atau unit dari payload. Email ganda (termasuk perbedaan kapitalisasi) mengembalikan 409. Dua penulisan yang bersamaan menghasilkan paling banyak satu user per email.
- Akun publik baru belum dapat memperoleh sesi sebelum email terverifikasi. Verifikasi dan pengiriman ulang memakai cookie HttpOnly yang terikat ke akun, pemeriksaan Origin, dan rate limit. Kode sekali pakai disimpan sebagai HMAC dan dikirim lewat TLS untuk SMTP nonlokal.
- Callback dengan Google email yang belum verified, state replay, nonce keliru, atau sesi linking yang berbeda tidak mengubah akun. Sub yang sama tidak dapat berpindah user. Staff linking mempertahankan role dan unit.
- Onboarding mewajibkan nama, NIM, dan Program Studi. NIM dengan nol di depan tersimpan persis. NIM bentrok ditolak. Pengiriman ulang setelah profil lengkap menghasilkan `409 PROFILE_ALREADY_COMPLETED`, termasuk untuk data yang sama.
- Mahasiswa tanpa profil lengkap ditolak pada pengajuan. Mahasiswa tidak dapat melihat berkas milik Mahasiswa lain. Verifikator dari setiap unit ditolak pada unit lain, dan Kaprodi ditolak pada Program Studi yang tidak ditugaskan.
- Admin hanya mendapat pemantauan yang telah disepakati. Uji penolakan untuk akses isi berkas lintas pendaftar dan perubahan status sampai izin eksplisit tersedia.
- Setelah Logout, token sesi aktif lama ditolak pada API dan halaman terlindungi. Sesi perangkat lain tetap berlaku. Respons dari akun A tidak dapat dikirim kepada akun B melalui cache.
- Request mutasi lintas origin ditolak. Percobaan berlebih menghasilkan 429 dan `Retry-After`. Gangguan database pada Logout menghasilkan 503 saat status pencabutan belum dapat dipastikan.

[OWASP Top 10:2025](https://top10.owasp.org/2025/) · [OWASP Authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) · [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) · [OWASP CSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
