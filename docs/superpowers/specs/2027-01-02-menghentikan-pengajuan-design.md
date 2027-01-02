# [US-14] Menghentikan Pengajuan: dokumen desain

Status: disetujui. Tanggal: 2 Januari 2027. Pembaca: tim pengembang SIYudisium.

## Tujuan

Admin dapat menghentikan pengajuan yang tidak dilanjutkan, sehingga mahasiswa bisa mengajukan lagi. Mahasiswa yang pengajuannya macet tidak perlu menunggu Admin. Jika Admin salah menghentikan, pengajuan bisa diaktifkan lagi.

**Masalah yang perlu dihindari.** Sekarang batasnya satu pengajuan per periode, jadi mahasiswa yang macet di periode lama sudah bisa mengajukan di periode baru. Aturan "satu pengajuan aktif di semua periode" akan mengunci mereka kalau dipasang tanpa jalan keluar.

**Tidak termasuk:** permintaan berhenti dari mahasiswa, menyalin berkas lama ke pengajuan baru, membuka kembali satu unit (US-15), dan hasil sidang (US-22).

## Pendekatan

| Pilihan | Untung | Rugi |
|---|---|---|
| A. Admin menghentikan satu per satu | Paling kecil | Mahasiswa macet harus menunggu Admin |
| **B. Admin menghentikan, sistem membantu yang macet** | Mahasiswa tidak menunggu, Admin bisa memproses banyak sekaligus | Lebih banyak kondisi yang diuji |
| C. Mahasiswa meminta, Admin menyetujui | Ada permintaan tertulis | Menambah antrean yang kebutuhannya belum terbukti |

Dipilih: **B**, disetujui pada 2 Januari 2027.

## Istilah

| Di layar | Di kode | Arti |
|---|---|---|
| Hentikan pengajuan | `stop` | Tindakan Admin |
| Dihentikan | `dihentikan`, `stoppedAt` | Status keseluruhan |
| Aktifkan lagi | `reactivate` | Membatalkan penghentian |
| Tidak Bisa Dilanjutkan | `macet` | Ada unit yang menolak, dan periodenya tidak terbuka |

"Ditutup" hanya dipakai untuk periode. Di kode, `closed` juga sudah berarti status periode.

**Pengajuan aktif** adalah pengajuan dengan `stoppedAt` kosong, termasuk yang sudah 6/6.

## Aturan

1. Satu mahasiswa hanya boleh punya satu pengajuan aktif di semua periode.
2. Admin boleh menghentikan semua pengajuan aktif, termasuk yang 6/6. Pengajuan 6/6 mendapat peringatan tambahan.
3. Alasan wajib, 1 sampai 500 karakter setelah spasi di tepi dibuang.
4. Menghentikan tidak mengubah keputusan unit, penilaian berkas, `completedAt`, berkas, atau draf.
5. Saat mahasiswa mengirim pengajuan baru, pengajuan lamanya yang **macet** dihentikan otomatis. Semua pengajuan aktif lain menolak pengajuan baru.
6. Aktifkan lagi hanya bisa bila mahasiswa tidak punya pengajuan aktif lain.
7. Setelah dihentikan, keputusan unit, penilaian berkas, dan pengiriman perbaikan ditolak.
8. Mengajukan lagi di periode yang sama diizinkan. Ini usulan kami sampai K2 dijawab.

Syarat "macet" ditulis sekali di server, lewat ekspresi SQL yang dipakai daftar Admin, dashboard, dan pengiriman pengajuan. Jika K1 mengizinkan perbaikan setelah periode berakhir, cukup ekspresi ini dan `canRevise` yang berubah.

## Tampilan

### Admin: detail pengajuan

Tombol "Hentikan pengajuan" ada di bagian bawah isi detail, terpisah dari tombol X. Tombolnya bergaris, bukan warna utama.

```
Hentikan Pengajuan Budi Santoso?
Periode Januari 2027 · 4 dari 6 unit sudah menyetujui

• Hilang dari antrean semua unit
• Berkas dan riwayat tetap tersimpan
• Budi Santoso bisa membuat pengajuan baru

Alasan (wajib, dikirim ke mahasiswa)
( ) Atas permintaan mahasiswa
( ) Salah memilih periode
( ) Perbaikan tidak dikirim sampai periode berakhir
( ) Lainnya
    [ Tulis alasannya                    ] 0/500

            [Jangan hentikan]  [Hentikan pengajuan]
```

- Tidak ada alasan yang terpilih otomatis. Kolom teks hanya muncul dan wajib diisi pada "Lainnya".
- Kata-kata alasan dibuat netral karena dibaca Admin dan mahasiswa.
- Jika belum memilih alasan, tombol tetap bisa ditekan. Dialog menunjukkan pesan dan memindahkan fokus ke pilihan alasan.
- Peringatan 6/6: "Semua unit sudah menyetujui pengajuan ini. Jika dihentikan, mahasiswa harus mengulang dari awal di pengajuan baru."
- Jika data berubah, dialog tetap terbuka dengan pilihan alasan yang sama dan kondisi terbaru. Admin menekan tombol sekali lagi.
- Selama menyimpan, dialog tidak bisa ditutup.

Setelah dihentikan, bagian atas detail menampilkan pelaku, waktu, dan alasan. Tombolnya menjadi "Aktifkan lagi". Jika mahasiswa punya pengajuan aktif lain, tombol itu nonaktif dengan penjelasan "Mahasiswa sudah punya pengajuan aktif di Periode Maret 2027."

"Aktifkan lagi" memakai konfirmasi singkat tanpa alasan, karena mahasiswa akan menerima email.

### Admin: daftar dan banyak sekaligus

- Filter status mendapat dua pilihan baru: "Dihentikan" dan "Tidak Bisa Dilanjutkan".
- Kotak centang hanya muncul pada filter "Tidak Bisa Dilanjutkan". Batasnya satu halaman, yaitu 20 pengajuan.
- Pilihan dikosongkan saat filter, pencarian, atau halaman berubah.
- Dialognya sama, dengan daftar nama yang bisa digulir.
- Hasil: "18 pengajuan dihentikan. 2 dilewati karena datanya berubah." Yang dilewati tetap tercentang setelah daftar dimuat ulang, selama masih ada di daftar.

### Admin: Beranda

- Satu baris "7 pengajuan tidak bisa dilanjutkan" dengan tautan ke filter tadi. Hitungannya dari semua periode. Baris ini tidak tampil bila jumlahnya nol.
- Pengajuan yang dihentikan tidak masuk total, grafik, antrean unit, dan daftar belum ditangani. Keterangan total menyebut "2 dihentikan" bila ada.
- Aktivitas terbaru tetap menampilkan penghentian.

### Mahasiswa

| Kondisi | Yang tampil |
|---|---|
| Dihentikan, ada periode terbuka | Langkah "Mulai Pengajuan Yudisium", dengan catatan berisi alasan |
| Dihentikan, tidak ada periode terbuka | "Pengajuan Dihentikan", alasan, dan kapan periode berikutnya dibuka bila jadwalnya ada |
| Macet, ada periode terbuka | Langkah mulai, dengan catatan bahwa pengajuan lama berhenti saat yang baru dikirim |
| Pengajuan lama masih diperiksa atau sudah 6/6 | Formulir tidak ditampilkan. Ada penjelasan dan tautan ke pengajuan yang aktif |

- Dialog kirim menambahkan "Pengajuan Anda di Periode Januari 2027 akan dihentikan dan persetujuan unitnya tidak ikut pindah." bila berlaku.
- Pengajuan yang dihentikan tetap bisa dibuka beserta berkasnya, tetapi tidak muncul di halaman Perbaikan dan tidak dihitung di lencana menu.

### Verifikator

Pengajuan hilang dari antrean dan hitungannya. Tautan lama menampilkan detail yang hanya bisa dibaca, dengan keterangan "Pengajuan ini dihentikan Admin." Jika penghentian terjadi saat dialog keputusan terbuka, pesannya juga menyebut hal itu.

### Email

| Kejadian | Email |
|---|---|
| Admin menghentikan | Alasan, periode, dan tautan ke Beranda |
| Admin mengaktifkan lagi | Pemberitahuan dan tautan ke Beranda |
| Berhenti otomatis | Tidak ada, karena mahasiswa sendiri yang mengirim pengajuan baru |

Email dikirim setelah data tersimpan. Email yang gagal dicatat dan tidak membatalkan penghentian. Untuk banyak pengajuan, email dikirim satu per satu.

## Database

### Migrasi pertama: hanya menambah

- `yudisium_applications.stopped_at`, boleh kosong. Alasan dan pelaku dibaca dari peristiwa terakhir, supaya tidak tersimpan dua kali.
- `application_verification_events.unit` dan `decision_status` boleh kosong.
- Jenis peristiwa baru:

| Jenis | Pelaku | Unit dan status | Alasan |
|---|---|---|---|
| `stopped` | admin atau mahasiswa | kosong | wajib |
| `reactivated` | admin | kosong | kosong |

CHECK yang baru harus menulis `unit IS NOT NULL AND decision_status IS NOT NULL` untuk tiga jenis lama. Tanpa itu, perbandingan dengan NULL menghasilkan NULL dan PostgreSQL menerima baris yang salah.

Peristiwa berhenti otomatis memakai pelaku mahasiswa dan alasan "Dilanjutkan di {nama periode baru}".

### Migrasi kedua: mengganti batas

- Hapus `yudisium_applications_student_period_unique`.
- Tambah indeks unik pada `student_id` dengan syarat `stopped_at IS NULL`.

Dijalankan hanya setelah semua ini terpenuhi:

1. Kode US-14 sudah ada di `main` dan semua branch yang masih dipakai sudah diperbarui. Kode lama memakai `ON CONFLICT (student_id, period_id)`, yang gagal setelah batas lama dihapus.
2. Tidak ada mahasiswa dengan dua pengajuan aktif. Admin membereskannya lewat fitur ini.

Sebelum migrasi kedua, server sudah menjaga aturan satu pengajuan aktif lewat penguncian baris mahasiswa. Yang belum bisa hanyalah mengajukan lagi di periode yang sama.

Setiap migrasi ke database bersama membutuhkan persetujuan tersendiri. Jangan memakai fitur ini di database bersama selama masih ada teman yang menjalankan kode lama, karena tampilan riwayatnya belum mengenal peristiwa baru.

## API

| Endpoint | Isi | Hasil |
|---|---|---|
| `POST /api/admin/applications/stop` | `applications`: 1 sampai 20 `{ applicationId, expectedUpdatedAt }`, `reason` | `{ stopped: [id], skipped: [{ applicationId, reason }] }` |
| `POST /api/admin/applications/reactivate` | `applicationId`, `expectedUpdatedAt` | Detail terbaru |

- Satu pengajuan dan banyak pengajuan memakai endpoint yang sama. Tiap pengajuan punya transaksi sendiri.
- Alasan dilewati: `changed`, `already_stopped`, `not_found`.
- Kode error baru: `APPLICATION_STOPPED` (409, "Pengajuan ini sudah dihentikan Admin."), `APPLICATION_CHANGED` (409), dan `ACTIVE_APPLICATION_EXISTS` (409, "Anda masih punya pengajuan aktif.").
- Hanya Admin. Role lain mendapat 403, tanpa sesi 401.

### Penguncian

Urutannya selalu akun, lalu pengajuan, supaya tidak saling menunggu.

- **Kirim pengajuan baru:** kunci akun mahasiswa untuk perubahan (sekarang hanya untuk dibaca), kunci pengajuan aktifnya, hentikan bila macet, lalu simpan yang baru. Semuanya dalam satu transaksi, jadi pengajuan lama tetap aktif bila pengiriman gagal.
- **Hentikan:** kunci pengajuan, bandingkan `updatedAt`, simpan waktu dan peristiwa.
- **Aktifkan lagi:** kunci akun mahasiswa, kunci pengajuan, lalu periksa pengajuan aktif lain.
- **Simpan draf:** periksa aturan yang sama, supaya mahasiswa tidak mengunggah berkas yang akhirnya ditolak.

## Bagian kode yang terdampak

| Bagian | Perubahan |
|---|---|
| `src/server/yudisium/` | File baru untuk hentikan dan aktifkan. `student-submission.ts`, `submission.ts`, `verification-history.ts`, `result-email.ts` |
| `deriveApplicationProgress` | Menerima `stoppedAt` dan mengembalikan status `dihentikan` |
| `admin-applications.ts`, `admin-dashboard.ts` | Status, filter, dan hitungan di SQL |
| `verifier-applications.ts` | Antrean, `lockReason: "stopped"`, penilaian berkas |
| `yudisium-requirements.ts` | Daftar verifikator di file ini juga menyaring yang dihentikan |
| `student-home.ts`, `student-revision-workspace.tsx` | Langkah baru. Halaman Perbaikan sekarang menyaring lewat status unit, jadi yang dihentikan harus dikecualikan |
| Riwayat Admin, Beranda Admin, linimasa mahasiswa | Peristiwa tanpa unit tampil sebagai "Pengajuan", dan tetap tampil saat riwayat disaring per unit |
| Dokumen | Kontrak API, matriks RBAC, rules backend, peta proyek, dan kriteria US-14 di `SPRINT_PLAN.md` |

Daftar periode yang "sudah diajukan" dihitung dari pengajuan aktif mulai migrasi kedua. Sebelum itu tetap dari semua pengajuan, supaya formulir periode yang sama tidak tampil lalu gagal dikirim. Catatan "draf di periode yang tidak dibuka" tetap memakai semua pengajuan, supaya berkas pengganti lama tidak disebut draf yang belum dikirim.

## Kelemahan yang diterima

- **Persetujuan unit tidak pindah ke pengajuan baru.** Ini sama seperti sekarang. Cerita "Pakai lagi berkas lama" bisa mengurangi bebannya nanti.
- **Periode yang ditutup sementara dianggap berakhir.** Mahasiswa bisa memulai pengajuan baru di periode lain. Dialog kirim sudah memperingatkan, dan keputusan ada di mahasiswa.
- **Email penghentian tidak bisa ditarik.** Mengaktifkan lagi mengirim email kedua.
- **Tanda berkas yang belum menjadi keputusan unit tidak dianggap perubahan data.** Tandanya tetap tersimpan.

## Pengujian

1. Lima kriteria US-14, termasuk 401 dan 403.
2. Alasan kosong, hanya spasi, dan lebih dari 500 karakter.
3. Status yang sama di daftar Admin, dashboard, dan `deriveApplicationProgress` untuk data yang sama.
4. Keputusan unit dan penghentian bersamaan. Dua pengiriman bersamaan dari satu mahasiswa.
5. Pengiriman baru yang gagal tidak menghentikan pengajuan lama.
6. Pengajuan macet berhenti otomatis. Yang Menunggu, 6/6, dan masih bisa diperbaiki tidak.
7. Aktifkan lagi mengembalikan semua keputusan, dan ditolak bila ada pengajuan aktif lain.
8. Banyak sekaligus dengan sebagian dilewati.
9. CHECK menolak peristiwa lama tanpa unit. Migrasi diuji dari database berisi data.
10. Berkas tetap bisa dibuka sesuai hak akses.
11. Tampilan di ponsel dan komputer, tema terang dan gelap, keyboard, dan gerakan dikurangi.

## Urutan pengerjaan

1. Merge US-11, karena mengubah query antrean yang sama.
2. Migrasi pertama, aturan server, endpoint, dan tes.
3. Detail Admin, tampilan verifikator, tampilan mahasiswa, dan email.
4. Filter, banyak sekaligus, dan Beranda Admin.
5. Merge ke `main`, semua branch diperbarui, data ganda dibereskan.
6. Migrasi kedua lewat PR tersendiri.

RagilCahyadi mengerjakan fitur. fahmimubarok03 mengatur nomor dan waktu migrasi bersama US-16 dan US-18. HildaKholifah menjalankan skenario uji.

## Keputusan yang menunggu dosen

- **K2:** bolehkah mengajukan lagi di periode yang sama? Jika tidak, tambah satu pemeriksaan saat mengirim.
- **K1:** bolehkah perbaikan dilanjutkan setelah periode berakhir? Jika ya, syarat "macet" ikut berubah.

## Diserahkan ke pengembang

Nama file dan komponen, cara menumpuk dialog, warna lencana "Dihentikan" (netral, tidak merah atau kuning), dan animasi, selama mengikuti `DESIGN.md` dan rules proyek.
