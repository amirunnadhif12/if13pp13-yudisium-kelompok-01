# Matriks RBAC

## Urutan pemeriksaan

1. Autentikasi menentukan identitas dari sesi database aktif. Request yang membutuhkan sesi tanpa autentikasi memperoleh `401`.
2. Role menentukan izin untuk memanggil tindakan. Origin, role, atau prasyarat tindakan yang tidak terpenuhi ditolak dengan `403` sesuai kontrak. Gunakan `404` untuk objek individual di luar cakupan yang keberadaannya perlu disembunyikan.
3. Kepemilikan dan unit menentukan objek dalam cakupan. Query list hanya mengembalikan data yang boleh dilihat. Query detail, unduh, dan pembaruan status memakai filter scope pada pembacaan dan penulisan.
4. Prasyarat menentukan apakah tindakan bisa dilakukan saat ini, misalnya profil lengkap dan state berkas yang sesuai. Izin yang belum ada di spesifikasi bersifat ditolak. Proxy dan redirect hanya untuk navigasi.

## Permission

| Resource / action | mahasiswa | verifikator | admin |
|---|---|---|---|
| Akun aktif / baca DTO | Akun sendiri | Akun sendiri | Akun sendiri |
| Identitas Google / mulai linking | Akun sendiri, pembuktian ulang | Akun sendiri, pembuktian ulang | Akun sendiri, pembuktian ulang |
| Pengaturan akun / kontak, foto, kata sandi | Akun sendiri | Akun sendiri | Akun sendiri |
| Foto profil / lihat milik pengguna lain | Ditolak | Mahasiswa yang sudah mengajukan. Kaprodi hanya Program Studinya | Semua pengguna |
| Sesi / Logout | Sesi pemanggil | Sesi pemanggil | Sesi pemanggil |
| Profil Mahasiswa / isi | Profil sendiri, satu kali. Pengiriman ulang setelah lengkap ditolak dengan `409`. | Ditolak | Ditolak |
| Pengajuan dan berkas / lihat | Pemilik dari sesi | Berkas sesuai unit dan penugasan | Semua pengajuan dan berkas |
| Berkas / ajukan | Milik sendiri, profil lengkap | Ditolak | Semua pengajuan |
| Berkas / tinjau, verifikasi, setujui, tolak | Ditolak | Berkas yang ditugaskan ke unit, dengan batas Program Studi untuk Kaprodi dan status yang mengizinkan transisi | Semua unit dan Program Studi |
| Data pendaftar / pantau ringkasan status | Ditolak untuk cakupan lintas pendaftar | Ditolak untuk cakupan lintas unit | Semua pendaftar, hanya data dan status yang perlu untuk pemantauan |
| Pengajuan / hentikan dan aktifkan lagi | Ditolak. Pengajuan yang tidak bisa dilanjutkan berhenti otomatis saat mahasiswa mengirim yang baru. | Ditolak | Semua pengajuan, satu per satu atau sampai 20 sekaligus, dengan alasan yang dikirim ke mahasiswa |
| Periode yudisium / lihat daftar, buat, buka, dan tutup | Ditolak | Ditolak | Diizinkan. Perubahan status memerlukan konfirmasi. |
| Penerimaan yudisium / lihat ketersediaan di portal Mahasiswa | Diizinkan | Ditolak | Status per periode tersedia di dashboard Admin |
| Berkas / baca isi lintas pendaftar di luar hak unit | Ditolak | Ditolak | Diizinkan |
| Akun staf / provisioning awal | Ditolak | Ditolak | Proses internal melalui operator berwenang, di luar API publik |
| Daftar akun | Ditolak | Ditolak | Cari dan filter nama, email, peran, unit, verifikasi email, dan kelengkapan profil |
| Detail akun / lihat riwayat akses | Ditolak | Ditolak | Lihat identitas akun, status profil, serta pelaku, waktu, dan perubahan akses. |
| Role dan penugasan / ubah | Ditolak | Ditolak | Semua akun dan role. Kaprodi wajib memiliki Program Studi. |
| Akun / nonaktifkan, aktifkan kembali, hapus | Ditolak | Ditolak | Semua akun, termasuk akun sendiri, dengan konfirmasi. Penonaktifan mencatat alasan. |

Riwayat `user_access_changes` menyimpan nama pelaku saat tindakan dilakukan dan tetap tersedia setelah akun dihapus. Perubahan penugasan dan penonaktifan mencabut sesi akun dalam satu transaksi. Profil akademik tetap tersimpan saat role berubah. Jika Admin mengubah role, menonaktifkan, atau menghapus akunnya sendiri, sesi tersebut berakhir. Provisioning internal menyediakan jalur pemulihan bila akses seluruh Admin terputus.

Pendaftaran publik selalu menetapkan role `mahasiswa` di server. Aksi domain berkas di tabel menjadi aturan untuk sub-issue resource terkait. Kontrak HTTP US-01 hanya memuat operasi autentikasi dan onboarding.

## Unit Verifikator

Scope berasal dari penugasan resource yang disimpan server. Resource yang diberikan untuk sebuah unit diperiksa terhadap unit akun. Untuk Kaprodi, pemeriksaan tambahan mencocokkan Program Studi resource dengan penugasan akun. Jika assignment Kaprodi belum tersedia atau tidak cocok, akses ditolak.

| Unit | Resource dalam cakupan | Aksi |
|---|---|---|
| perpustakaan | Berkas ditugaskan ke Perpustakaan | Tinjau, verifikasi, setujui, tolak sesuai state |
| akademik | Berkas ditugaskan ke Akademik | Tinjau, verifikasi, setujui, tolak sesuai state |
| kaprodi | Berkas ditugaskan ke Kaprodi dan Program Studi yang ditugaskan ke akun | Tinjau, verifikasi, setujui, tolak sesuai state |
| keuangan | Berkas ditugaskan ke Keuangan | Tinjau, verifikasi, setujui, tolak sesuai state |
| laboratorium | Berkas ditugaskan ke Laboratorium | Tinjau, verifikasi, setujui, tolak sesuai state |
| kemahasiswaan | Berkas ditugaskan ke Kemahasiswaan | Tinjau, verifikasi, setujui, tolak sesuai state |

## Navigasi sesudah autentikasi

| Kondisi dari server | nextPath |
|---|---|
| Mahasiswa, profil belum lengkap | `/onboarding` |
| Mahasiswa, profil lengkap | `/dashboard/mahasiswa` |
| Verifikator, unit valid | `/dashboard/verifikator/{verifierUnit}` |
| Admin | `/dashboard/admin` |

Backend membentuk path dari daftar tetap. Frontend memakai `nextPath` dari respons Sign In, callback, atau `GET /api/auth/me`. Akun Mahasiswa tanpa profil lengkap tetap bisa mengakses onboarding dan operasi akun sendiri. Pengajuan berkas ditolak sampai profil lengkap.

[OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) · [Next.js Authentication](https://nextjs.org/docs/app/guides/authentication)
