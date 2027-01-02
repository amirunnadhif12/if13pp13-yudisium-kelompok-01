# Rencana Sprint 3–5 SIYudisium UISI

Status: usulan, menunggu persetujuan tim. Setiap sprint berdurasi 2 minggu. Sprint 5 adalah sprint terakhir.

| Sprint | Tujuan | Hasil yang bisa didemokan |
|---|---|---|
| **3** | Pengajuan yang ditolak bisa diperbaiki sampai disetujui | Ditolak → email → ganti berkas → diperiksa ulang → 6/6 |
| **4** | Data kelulusan lengkap dan masalah diketahui sebelum mengajukan | Tanggungan, cek kesiapan, biodata, pengajuan ditutup atau dibuka kembali |
| **5** | Pengajuan berakhir dengan kelulusan resmi | Sidang yudisium → SK → unduh dokumen → laporan |

Ukuran isu: **S** = kecil, **M** = sedang, **L** = besar. Ukuran ini perkiraan awal. Tim menyepakatinya saat sprint planning.

---

# Tim dan Aturan GitHub Project

| Anggota | Akun GitHub | Peran | Tanggung jawab di papan |
|---|---|---|---|
| Latifah | `Latifah254` | Project Manager | Menjaga papan, menghubungi dosen, menutup sprint |
| Hilda | `HildaKholifah` | Quality Assurance Engineer | Menguji kriteria penerimaan, mencatat bug |
| Ragil | `RagilCahyadi` | Front-end dan Back-end Developer | Mengerjakan satu fitur penuh, FE dan BE |
| Nadhif | `amirunnadhif12` | Front-end dan Back-end Developer | Mengerjakan satu fitur penuh, FE dan BE |
| Fahmi | `fahmimubarok03` | DevOps dan Integration Engineer | Migrasi, SMTP, integrasi, rilis |

**Aturan utama:** satu fitur adalah satu isu yang mencakup FE dan BE. Setiap isu fitur dipegang **satu developer saja**, RagilCahyadi atau amirunnadhif12. HildaKholifah, fahmimubarok03, dan Latifah254 boleh menjadi assignee tambahan.

## Cara mengisi panel isu

| Kolom | Aturan |
|---|---|
| **Type** | `Feature` untuk user story, `Task` untuk pengujian dan rilis, `Bug` untuk kesalahan yang ditemukan saat pengujian |
| **Labels** | `enhancement` untuk fitur baru, `bug` untuk kesalahan |
| **Priority** | `P0-Critical`: tujuan sprint gagal tanpanya. `P1-High`: penting. `P2-Medium`: boleh ditunda. `P3-Low`: cadangan |
| **Sprint** | Sprint tempat isu dikerjakan |
| **Workstream** | Pilih bagian yang pekerjaannya paling besar, karena isu mencakup FE dan BE |
| **Blocked by** | Isu yang harus selesai sebelum isu ini boleh dimulai |
| **Relates to** | Isu yang saling memengaruhi |
| **Parent issue** | Kosong, karena tidak ada sub-isu |
| **Development** | PR yang mengerjakan isu tersebut |

## Aturan menulis user story

1. **Setiap user story wajib memuat story dan kriteria penerimaan.** Isu tanpa salah satunya tidak boleh masuk **Ready**.
2. **Format story:** Sebagai **[peran]**, saya ingin **[satu tujuan]**, agar **[manfaat]**.
3. **Satu story untuk satu peran dan satu fitur.** Jika ada dua peran atau dua tujuan, pecah menjadi dua isu.
4. **Bahasanya mengalir, sehari-hari, dan tetap formal.** Pakai "saya", bukan "aku" atau "gue". Hindari istilah teknis dan slang.
5. **Story menjelaskan kebutuhan, bukan solusi.** Endpoint, tabel, dan alamat halaman ditulis di Pembagian Tugas.
6. **Format kriteria:** Ketika **[kondisi atau tindakan]**, maka **[hasil yang bisa diperiksa]**. Sertakan minimal satu kondisi gagal atau penolakan akses.
7. **Pekerjaan tanpa pengguna bukan user story.** Pengujian dan rilis memakai Type `Task` dengan kode QA, tanpa kalimat "Sebagai…".

| Dasar | Isi yang dipakai |
|---|---|
| [Lucassen dkk., 2016, *Requirements Engineering*](https://link.springer.com/article/10.1007/s00766-016-0250-x) | Kerangka Quality User Story dengan 13 kriteria mutu, antara lain: lengkap peran dan tujuannya, satu fitur, berorientasi masalah, dan seragam |
| [Lucassen dkk., 2016, REFSQ](https://link.springer.com/doi/10.1007/978-3-319-30282-9_14) | Survei 182 praktisi: bagian "agar" dinilai penting, dan INVEST berguna bagi tim yang belum berpengalaman |
| [Molenaar dan Dalpiaz, 2025](https://webspace.science.uu.nl/~dalpi001/papers/mole-dalp-25-re.pdf) | Studi 1.345 user story: kriteria penerimaan berkaitan dengan penyelesaian tepat waktu, walaupun hubungannya lemah |
| [Jeffries, 2001](https://ronjeffries.com/xprog/articles/expcardconversationconfirmation/) | Card, Conversation, Confirmation: kriteria yang bisa diuji adalah bagian dari user story. Sumber praktisi, bukan jurnal |

Format "Ketika…, maka…" adalah pilihan tim, disederhanakan dari pola Given–When–Then. Sumber di atas tidak mewajibkannya.

## Pergerakan kartu

| Kolom | Kartu masuk jika | Dipindahkan oleh |
|---|---|---|
| **Backlog** | Ide sudah dicatat | Latifah254 |
| **Ready** | Story dan kriteria penerimaan lengkap, dan tidak ada Blocked by yang terbuka | Latifah254 |
| **In Progress** | FE atau BE mulai dikerjakan | Developer |
| **Review** | FE dan BE selesai, PR terakhir siap ditinjau | Developer |
| **Done** | Pengujian lulus dan PR digabung ke `main` | HildaKholifah |

- Setiap developer mengerjakan paling banyak satu isu In Progress.
- RagilCahyadi meninjau PR amirunnadhif12, dan sebaliknya. Peninjau tidak perlu menjadi assignee.
- Satu isu boleh memiliki beberapa PR. Tulis `Refs #nomor` pada PR awal dan `Closes #nomor` hanya pada PR terakhir.

---

# Sprint 3

Isi: 6 user story dan 1 isu pengujian.

| Isu | Judul | Developer | Assignee lain | Priority | Workstream | Ukuran |
|---|---|---|---|---|---|---|
| US-08 | Mengganti dan Mengirim Ulang Berkas yang Ditolak | **RagilCahyadi** | fahmimubarok03, HildaKholifah | P0-Critical | Backend Development | L |
| US-09 | Membandingkan Berkas Lama dan Baru | **amirunnadhif12** | HildaKholifah | P1-High | Frontend Development | S |
| US-10 | Menerima Email Hasil Pemeriksaan | **amirunnadhif12** | fahmimubarok03, HildaKholifah | P1-High | Backend Development | S |
| US-11 | Melihat Antrean dari Semua Periode | **amirunnadhif12** | HildaKholifah | P0-Critical | Backend Development | M |
| US-12 | Melihat Beranda Unit | **amirunnadhif12** | HildaKholifah | P2-Medium | Frontend Development | M |
| US-13 | Melihat Beranda Mahasiswa | **RagilCahyadi** | HildaKholifah | P2-Medium | Frontend Development | M |
| QA-03 | Uji Alur Penuh dan Rilis Sprint 3 | – | HildaKholifah, fahmimubarok03, Latifah254 | P0-Critical | Quality Assurance | M |

US-08 sampai US-13 memakai Type `Feature` dan label `enhancement`. QA-03 memakai Type `Task` tanpa label. Nilai Sprint untuk semuanya adalah **Sprint 3**.

amirunnadhif12 memegang empat isu dan RagilCahyadi dua, karena US-08 paling besar dan memuat migrasi database.

## Sebelum mulai

- **K1, Latifah254 menanyakan ke dosen:** apakah mahasiswa boleh memperbaiki berkas setelah periode ditutup? Selama belum dijawab, ikuti perilaku kode sekarang: revisi hanya saat periode terbuka.
- **Isu #142** (US-08 lama) sudah ditutup dan diarsipkan, karena fungsi menyetujui dan menolak sudah dikerjakan di US-07 (#141). Buat isu baru untuk US-08 di dokumen ini.
- **RagilCahyadi dan amirunnadhif12** menyepakati bentuk versi berkas dan alamat halaman Perbaikan pada hari 1, karena US-09 dan US-10 memakainya.

## Urutan kerja

| Waktu | RagilCahyadi | amirunnadhif12 | fahmimubarok03 | HildaKholifah | Latifah254 |
|---|---|---|---|---|---|
| Minggu 1 | US-08 | US-11 → US-10 | Uji migrasi US-08, SMTP US-10 | Skenario uji, lalu uji US-11 | K1, isi papan |
| Minggu 2 | US-13 | US-09 → US-12 | Lingkungan demo | Uji setiap isu yang masuk Review | Pantau penghambat |
| 3 hari terakhir | Perbaikan bug | Perbaikan bug | QA-03 | QA-03 | QA-03 dan demo |

Jika US-08 belum selesai pada akhir minggu 1, pindahkan US-13 lalu US-12 ke Sprint 4. US-08 dan US-11 harus selesai bersama karena tanpa US-11 berkas yang sudah diperbaiki bisa tidak terlihat oleh Verifikator.

---

## [US-08] Mengganti dan Mengirim Ulang Berkas yang Ditolak

### User Story

Sebagai **Mahasiswa**, saya ingin memperbaiki berkas yang ditolak langsung dari pengajuan saya, agar saya tidak perlu mengulang semuanya dari awal.

| Panel | Isi |
|---|---|
| Assignees | RagilCahyadi, fahmimubarok03, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P0-Critical` |
| Sprint | Sprint 3 |
| Workstream | `Backend Development` |
| Blocked by | – |
| Relates to | US-07 (#141), US-09, US-10, US-11 |

**Kondisi sekarang:** `application_documents` hanya menerima satu berkas per persyaratan. `recordStudentResubmission` hanya mengubah status: tidak mengganti berkas, dan menghapus alasan penolakan per persyaratan. Fungsi itu belum dipakai oleh API.

### Kriteria Penerimaan

- [ ] Ketika ada berkas yang ditolak, maka mahasiswa melihat semuanya per unit beserta alasan dan tanggalnya di satu tempat.
- [ ] Ketika semua berkas yang ditolak pada satu unit sudah diganti, maka mahasiswa dapat mengirim ulang unit itu dan statusnya kembali **Menunggu**.
- [ ] Ketika masih ada berkas ditolak yang belum diganti, maka pengiriman ulang ditolak dan berkas yang kurang ditampilkan.
- [ ] Ketika satu unit dikirim ulang, maka unit lain dan berkas yang sudah disetujui tidak berubah.
- [ ] Ketika berkas diganti, maka berkas lama dan alasan penolakannya tetap tersimpan.
- [ ] Ketika mahasiswa lain mencoba mengganti berkas itu, maka permintaannya ditolak.

### Pembagian Tugas

- [ ] **RagilCahyadi:** migrasi versi berkas, dengan berkas yang sudah ada menjadi versi 1. Endpoint revisi menyimpan berkas, status, `revisionCount`, dan riwayat `resubmitted` dalam satu transaksi, dan membalas `422` beserta daftar yang kurang bila belum lengkap. Batas jenis dan ukuran berkas sama dengan pengajuan pertama.
- [ ] **RagilCahyadi:** halaman `/dashboard/mahasiswa/perbaikan` dan menu Perbaikan dengan jumlah berkas ditolak, komponen unggah yang ada, dialog konfirmasi, serta tampilan kosong, memuat, gagal, dan periode ditutup.
- [ ] **fahmimubarok03:** uji migrasi di PostgreSQL sementara, lalu terapkan ke Supabase setelah disetujui tim.
- [ ] **HildaKholifah:** uji pemilik lain mendapat `403`, klik ganda tidak membuat dua revisi, dan data lama tetap utuh.

---

## [US-09] Membandingkan Berkas Lama dan Baru

### User Story

Sebagai **Verifikator**, saya ingin membandingkan berkas baru dengan berkas yang sebelumnya saya tolak, agar saya bisa cepat memastikan kesalahannya sudah diperbaiki.

| Panel | Isi |
|---|---|
| Assignees | amirunnadhif12, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P1-High` |
| Sprint | Sprint 3 |
| Workstream | `Frontend Development` |
| Blocked by | US-08 |
| Relates to | US-07 (#141) |

### Kriteria Penerimaan

- [ ] Ketika berkas pernah direvisi, maka versi terbaru tampil sebagai berkas utama dan versi lama dapat dibuka.
- [ ] Ketika berkas pengganti dibuka, maka alasan penolakan sebelumnya terlihat.
- [ ] Ketika berkas belum pernah direvisi, maka tampilannya seperti sekarang, tanpa pilihan versi.
- [ ] Ketika Verifikator dari unit lain, atau Kaprodi dari Program Studi lain, mencoba membuka versi lama, maka aksesnya ditolak.

### Pembagian Tugas

- [ ] **amirunnadhif12:** daftar versi pada detail Verifikator, dan hak akses untuk membuka versi lama.
- [ ] **amirunnadhif12:** pilihan versi pada pratinjau berkas, dapat dipakai di desktop dan ponsel.
- [ ] **HildaKholifah:** uji tanpa revisi, satu revisi, dan beberapa revisi. Uji akses lintas unit dan Program Studi ditolak.

---

## [US-10] Menerima Email Hasil Pemeriksaan

### User Story

Sebagai **Mahasiswa**, saya ingin mendapat email begitu hasil pemeriksaan keluar, agar saya tidak perlu bolak-balik membuka aplikasi.

| Panel | Isi |
|---|---|
| Assignees | amirunnadhif12, fahmimubarok03, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P1-High` |
| Sprint | Sprint 3 |
| Workstream | `Backend Development` |
| Blocked by | – |
| Relates to | US-08, karena email menaut ke halaman Perbaikan |

**Kondisi sekarang:** pengiriman SMTP sudah ada di `src/server/auth/email-delivery.ts` untuk OTP dan atur ulang kata sandi.

### Kriteria Penerimaan

- [ ] Ketika unit menolak pengajuan, maka mahasiswa menerima satu email berisi nama unit, alasan, dan tautan untuk memperbaiki berkas.
- [ ] Ketika Verifikator baru menilai satu persyaratan dan belum memutuskan unitnya, maka email belum dikirim.
- [ ] Ketika pengajuan mencapai 6/6, maka mahasiswa menerima email bahwa semua berkas disetujui. Email tidak menyebut mahasiswa sudah lulus.
- [ ] Ketika email gagal terkirim, maka keputusan Verifikator tetap tersimpan.

### Pembagian Tugas

- [ ] **amirunnadhif12:** kirim email setelah transaksi tersimpan, tanpa lampiran berkas, dan catat kegagalan di log tanpa data pribadi.
- [ ] **amirunnadhif12:** dua templat email, dan tautan tetap menuju halaman yang benar setelah pengguna login.
- [ ] **fahmimubarok03:** konfigurasi SMTP dan uji pengiriman.
- [ ] **HildaKholifah:** uji satu keputusan menghasilkan satu email, dan periksa tampilannya di desktop dan ponsel.

---

## [US-11] Melihat Antrean dari Semua Periode

### User Story

Sebagai **Verifikator**, saya ingin melihat pengajuan dari semua periode di satu antrean, agar tidak ada mahasiswa yang terlewat.

| Panel | Isi |
|---|---|
| Assignees | amirunnadhif12, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P0-Critical` |
| Sprint | Sprint 3 |
| Workstream | `Backend Development` |
| Blocked by | – |
| Relates to | US-07 (#141), US-08, US-12 |

**Kondisi sekarang:** `GET /api/verifiers/applications` tanpa `periodId` hanya mengambil satu periode yang sedang terbuka. Antrean menjadi kosong bila tidak ada periode terbuka.

### Kriteria Penerimaan

- [ ] Ketika periode sudah ditutup atau ada dua periode terbuka, maka semua pengajuan yang masih Menunggu tetap terlihat.
- [ ] Ketika Verifikator memilih satu periode, maka hanya pengajuan periode itu yang tampil. Pilihan bawaannya **Semua periode**.
- [ ] Ketika Verifikator memilih filter **Sudah diperbaiki**, maka hanya pengajuan hasil perbaikan yang tampil dengan penanda "Perbaikan ke-N".
- [ ] Ketika halaman dimuat ulang, maka filter, pencarian, dan urutan tetap sama.
- [ ] Ketika Kaprodi membuka antrean, maka hanya mahasiswa dari Program Studi yang ditugaskan yang tampil.

### Pembagian Tugas

- [ ] **amirunnadhif12:** tanpa `periodId`, kembalikan semua periode. Filter Sudah diperbaiki berarti status Menunggu dengan `resubmittedAt` terisi.
- [ ] **amirunnadhif12:** pemilih periode, filter, dan penanda. Animasi pengurutan memakai komponen yang sama dengan tabel lain.
- [ ] **HildaKholifah:** uji tanpa periode terbuka, dua periode terbuka, enam unit, dan pembatasan Kaprodi.

---

## [US-12] Melihat Beranda Unit

### User Story

Sebagai **Verifikator**, saya ingin melihat ringkasan pekerjaan unit begitu masuk, agar saya langsung tahu mana yang harus didahulukan.

| Panel | Isi |
|---|---|
| Assignees | amirunnadhif12, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P2-Medium` |
| Sprint | Sprint 3 |
| Workstream | `Frontend Development` |
| Blocked by | US-11 |
| Relates to | – |

### Kriteria Penerimaan

- [ ] Ketika Verifikator masuk, maka jumlah menunggu, jumlah sudah diperbaiki, dan waktu tunggu terlama terlihat.
- [ ] Ketika ada pengajuan yang menunggu, maka lima yang paling lama menunggu tampil dan dapat langsung dibuka.
- [ ] Ketika angka Beranda dibandingkan dengan antrean, maka hasilnya sama.
- [ ] Ketika tidak ada pengajuan yang menunggu, maka Beranda menampilkan keterangan kosong.

### Pembagian Tugas

- [ ] **amirunnadhif12:** ringkasan unit dari semua periode, dengan pembatasan unit dan Program Studi yang sama seperti antrean.
- [ ] **amirunnadhif12:** `/dashboard/verifikator/[unit]` menjadi Beranda, antrean pindah ke `/dashboard/verifikator/[unit]/antrean`, dan keduanya masuk ke menu. Tautan lama yang memuat filter diarahkan ke antrean.
- [ ] **HildaKholifah:** cocokkan angka Beranda dengan antrean untuk enam unit dan Kaprodi, serta uji tautan lama.

---

## [US-13] Melihat Beranda Mahasiswa

### User Story

Sebagai **Mahasiswa**, saya ingin langsung tahu langkah berikutnya begitu masuk ke aplikasi, agar saya tidak bingung dan tidak melewatkan tenggat.

| Panel | Isi |
|---|---|
| Assignees | RagilCahyadi, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P2-Medium` |
| Sprint | Sprint 3 |
| Workstream | `Frontend Development` |
| Blocked by | US-08 |
| Relates to | US-05 (#139) |

### Kriteria Penerimaan

- [ ] Ketika mahasiswa masuk, maka tampil **satu** tindakan utama sesuai kondisinya: tidak ada periode, belum mulai, ada draf, menunggu pemeriksaan, perlu perbaikan, atau semua disetujui.
- [ ] Ketika mahasiswa sudah mengajukan, maka status enam unit, sisa hari, dan lima aktivitas terakhir terlihat.
- [ ] Ketika status berubah, maka Beranda, halaman pengajuan, dan portal Admin menampilkan status yang sama.
- [ ] Ketika mahasiswa memiliki draf lama, maka draf itu tetap dapat dilanjutkan.

### Pembagian Tugas

- [ ] **RagilCahyadi:** ringkasan milik mahasiswa yang sedang masuk. Penentuan tindakan berikutnya ditulis sebagai fungsi murni di `src/lib` dan diuji untuk setiap kondisi.
- [ ] **RagilCahyadi:** `/dashboard/mahasiswa` menjadi Beranda, formulir pindah ke `/dashboard/mahasiswa/pengajuan`, dan keduanya masuk ke menu.
- [ ] **HildaKholifah:** uji keenam kondisi dan kelanjutan draf lama.

---

## [QA-03] Uji Alur Penuh dan Rilis Sprint 3

Isu `Task`, jadi tidak memakai kalimat user story.

| Panel | Isi |
|---|---|
| Assignees | HildaKholifah, fahmimubarok03, Latifah254 |
| Type | `Task` |
| Labels | – |
| Priority | `P0-Critical` |
| Sprint | Sprint 3 |
| Workstream | `Quality Assurance` |
| Blocked by | US-08, US-09, US-10, US-11 |
| Relates to | US-12, US-13 |

### Kriteria Penerimaan

- [ ] Alur lengkap lulus: kirim → ditolak → email → ganti berkas → diperiksa ulang → 6/6.
- [ ] Alur diuji untuk keenam unit, termasuk Kaprodi dengan Program Studi yang berbeda.
- [ ] Setiap kesalahan dicatat sebagai isu `Bug` dengan langkah mengulanginya, lalu diberikan ke developer isu asalnya. Bug P0 dan P1 selesai sebelum demo.

### Pembagian Tugas

- [ ] **HildaKholifah:** menjalankan pengujian dan mencatat bug.
- [ ] **fahmimubarok03:** memastikan migrasi dan SMTP berjalan di lingkungan demo.
- [ ] **Latifah254:** menentukan bug yang wajib selesai, serta menyiapkan data dan naskah demo.

---

## Definition of Done (semua user story)

- [ ] FE dan BE sudah tersambung, dan semua kriteria penerimaan lulus diuji HildaKholifah di browser.
- [ ] `npm run typecheck`, `npm run lint`, dan `npm run build` lulus.
- [ ] Developer menambah tes otomatis, dan seluruh tes integrasi lulus.
- [ ] Endpoint baru atau yang berubah tercatat di `docs/backend/api-contract.yaml` dan Scalar.
- [ ] Tampilan diperiksa di desktop, ponsel, tema terang, dan tema gelap.
- [ ] PR ditinjau developer lainnya.

## Risiko Sprint 3

| Risiko | Pencegahan | Penanggung jawab |
|---|---|---|
| US-08 terlambat dan menahan US-09 serta US-13 | Selesaikan database dan API lebih dulu dalam PR terpisah | RagilCahyadi |
| Database Supabase dipakai bersama | Uji migrasi di PostgreSQL sementara. Terapkan hanya setelah disetujui tim | fahmimubarok03 |
| Pengujian menumpuk di akhir | Uji setiap isu begitu masuk Review | HildaKholifah |
| Konflik di sidebar | Setiap isu hanya menambah menunya sendiri. Gabungkan `main` sebelum membuka PR | RagilCahyadi, amirunnadhif12 |

---

# Sprint 4

Enam user story pertama adalah isi utama. Type, label, dan aturan lainnya sama dengan Sprint 3. Pembagian Tugas tiap isu dirinci saat Sprint 3 hampir selesai.

| Isu | Developer | Assignee lain | Priority | Workstream | Ukuran | Blocked by |
|---|---|---|---|---|---|---|
| US-14 Menghentikan Pengajuan | **RagilCahyadi** | fahmimubarok03, HildaKholifah | P1-High | Backend Development | S | Keputusan K2 |
| US-15 Membuka Kembali Pengajuan 6/6 | **RagilCahyadi** | HildaKholifah | P1-High | Backend Development | S | US-14, keputusan K3 |
| US-16 Mengisi Biodata Kelulusan | **RagilCahyadi** | fahmimubarok03, HildaKholifah, Latifah254 | P0-Critical | Frontend Development | M | Keputusan K4 |
| US-17 Memeriksa Biodata Kelulusan | **RagilCahyadi** | HildaKholifah | P0-Critical | Frontend Development | M | US-16 |
| US-18 Mencatat Tanggungan Mahasiswa | **amirunnadhif12** | fahmimubarok03, HildaKholifah, Latifah254 | P1-High | Backend Development | M | Keputusan K5 |
| US-19 Melihat Cek Kesiapan | **amirunnadhif12** | HildaKholifah | P1-High | Frontend Development | M | US-18 |
| US-20 Menerima Notifikasi (cadangan) | **amirunnadhif12** | fahmimubarok03, HildaKholifah | P3-Low | Frontend Development | M | – |
| US-21 Membuat Pengumuman (cadangan) | **amirunnadhif12** | HildaKholifah | P3-Low | Frontend Development | S | US-20 |
| QA-04 Uji Alur Penuh dan Rilis Sprint 4 | – | HildaKholifah, fahmimubarok03, Latifah254 | P0-Critical | Quality Assurance | M | US-14 sampai US-19 |

RagilCahyadi mengerjakan US-16 dan US-17 lebih dulu karena SK di Sprint 5 membutuhkan biodata. US-14, US-16, dan US-18 membutuhkan migrasi, jadi fahmimubarok03 mengatur urutannya agar nomor migrasi tidak bentrok.

## [US-14] Menghentikan Pengajuan

### User Story

Sebagai **Admin**, saya ingin menghentikan pengajuan yang tidak dilanjutkan, agar mahasiswa bisa mengajukan lagi tanpa terhalang pengajuan lama.

| Panel | Isi |
|---|---|
| Assignees | RagilCahyadi, fahmimubarok03, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P1-High` |
| Sprint | Sprint 4 |
| Workstream | `Backend Development` |
| Blocked by | Keputusan K2 |
| Relates to | US-15 |

### Kriteria Penerimaan

- [ ] Ketika Admin menghentikan pengajuan dengan alasan, maka statusnya menjadi Dihentikan dan hilang dari antrean Verifikator.
- [ ] Ketika alasan kosong, maka pengajuan tidak dapat dihentikan.
- [ ] Ketika mahasiswa masih memiliki pengajuan aktif di periode mana pun, maka ia tidak dapat membuat pengajuan baru.
- [ ] Ketika pengajuan dihentikan, maka pelaku, waktu, dan alasannya tampil di riwayat, dan berkasnya tetap tersimpan.
- [ ] Ketika pengguna selain Admin mencoba menghentikan pengajuan, maka permintaannya ditolak.
- [ ] Ketika berkas ditolak dan periodenya sudah berakhir, maka pengajuan itu berhenti otomatis saat mahasiswa mengirim pengajuan baru di periode lain.
- [ ] Ketika Admin mengaktifkan lagi pengajuan yang dihentikan, maka semua keputusan unitnya kembali berlaku. Jika mahasiswa sudah punya pengajuan aktif lain, maka tindakan itu ditolak.
- [ ] Ketika Admin memilih beberapa pengajuan yang tidak bisa dilanjutkan, maka semuanya dapat dihentikan sekaligus, dan yang datanya berubah dilewati.

**Catatan teknis:** kata "Ditutup" hanya dipakai untuk periode. Tabel riwayat perlu migrasi karena belum menerima peristiwa tanpa unit. Mengajukan lagi di periode yang sama membutuhkan migrasi kedua. Rinciannya ada di `docs/superpowers/specs/2027-01-02-menghentikan-pengajuan-design.md`.

## [US-15] Membuka Kembali Pengajuan 6/6

### User Story

Sebagai **Admin**, saya ingin membuka kembali pemeriksaan unit yang ternyata keliru, agar kesalahannya bisa diperbaiki walaupun pengajuan sudah 6/6.

| Panel | Isi |
|---|---|
| Assignees | RagilCahyadi, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P1-High` |
| Sprint | Sprint 4 |
| Workstream | `Backend Development` |
| Blocked by | US-14, keputusan K3 |
| Relates to | US-08, US-22 |

### Kriteria Penerimaan

- [ ] Ketika Admin memilih unit dan mengisi alasan, maka hanya unit itu yang kembali Menunggu.
- [ ] Ketika unit dibuka kembali, maka pengajuan tidak lagi berstatus lengkap sampai unit itu menyetujuinya lagi.
- [ ] Ketika alasan kosong atau pengajuan belum 6/6, maka tindakan ditolak.
- [ ] Ketika unit dibuka kembali, maka pelaku, waktu, dan alasannya tampil di riwayat tanpa menghapus keputusan lama.

## [US-16] Mengisi Biodata Kelulusan

### User Story

Sebagai **Mahasiswa**, saya ingin mengisi biodata kelulusan saya sendiri, agar nama dan data saya tidak salah di SK dan ijazah.

| Panel | Isi |
|---|---|
| Assignees | RagilCahyadi, fahmimubarok03, HildaKholifah, Latifah254 |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P0-Critical` |
| Sprint | Sprint 4 |
| Workstream | `Frontend Development` |
| Blocked by | Keputusan K4 |
| Relates to | US-17, US-19 |

### Kriteria Penerimaan

- [ ] Ketika mahasiswa menyimpan biodata, maka isinya tetap ada saat dibuka kembali dan masih dapat diubah.
- [ ] Ketika kolom wajib kosong atau formatnya salah, maka biodata tidak dapat dikirim dan kolomnya ditandai.
- [ ] Ketika Akademik mengembalikan kolom yang salah, maka mahasiswa melihat catatannya dan dapat memperbaikinya.
- [ ] Ketika biodata sudah disetujui dan mahasiswa memilih Permanen, maka data terkunci.
- [ ] Ketika pengguna selain pemilik, Akademik, atau Admin mencoba membuka biodata, maka aksesnya ditolak.

**Isi biodata** mengikuti form Yudisium SIAKAD UISI: data lahir, orang tua, alamat, kontak, magang, judul tugas akhir dua bahasa, pembimbing, penguji, pas foto, dan tes bahasa.

## [US-17] Memeriksa Biodata Kelulusan

### User Story

Sebagai **Verifikator Akademik**, saya ingin memeriksa biodata kelulusan mahasiswa, agar kesalahan data ketahuan sebelum SK dibuat.

| Panel | Isi |
|---|---|
| Assignees | RagilCahyadi, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P0-Critical` |
| Sprint | Sprint 4 |
| Workstream | `Frontend Development` |
| Blocked by | US-16 |
| Relates to | US-22 |

### Kriteria Penerimaan

- [ ] Ketika biodata dikirim, maka biodata itu muncul di daftar pemeriksaan Akademik.
- [ ] Ketika ada kolom yang salah, maka Verifikator dapat menandai kolom itu dengan catatan wajib.
- [ ] Ketika semua kolom benar, maka Verifikator dapat menyetujui biodata dan mahasiswa dapat memilih Permanen.
- [ ] Ketika Verifikator dari unit lain membuka daftar ini, maka aksesnya ditolak.

## [US-18] Mencatat Tanggungan Mahasiswa

### User Story

Sebagai **Verifikator**, saya ingin mencatat tanggungan mahasiswa di unit saya, agar mereka bisa menyelesaikannya sebelum mengajukan yudisium.

| Panel | Isi |
|---|---|
| Assignees | amirunnadhif12, fahmimubarok03, HildaKholifah, Latifah254 |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P1-High` |
| Sprint | Sprint 4 |
| Workstream | `Backend Development` |
| Blocked by | Keputusan K5 |
| Relates to | US-19 |

### Kriteria Penerimaan

- [ ] Ketika Verifikator menambah tanggungan, maka NIM, jenis, dan cara menyelesaikannya wajib diisi.
- [ ] Ketika Verifikator mengimpor berkas Excel atau CSV, maka baris yang benar tersimpan dan baris yang salah ditampilkan beserta alasannya.
- [ ] Ketika tanggungan ditandai lunas, maka status dan tanggalnya berubah tanpa menghapus catatan.
- [ ] Ketika Verifikator membuka pengajuan, maka tanggungan yang belum lunas di unitnya terlihat.
- [ ] Ketika Verifikator mencoba mengubah tanggungan unit lain, maka permintaannya ditolak.

## [US-19] Melihat Cek Kesiapan

### User Story

Sebagai **Mahasiswa**, saya ingin mengecek apakah saya sudah siap mengajukan yudisium, agar pengajuan saya tidak ditolak karena hal yang bisa dibereskan lebih awal.

| Panel | Isi |
|---|---|
| Assignees | amirunnadhif12, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P1-High` |
| Sprint | Sprint 4 |
| Workstream | `Frontend Development` |
| Blocked by | US-18 |
| Relates to | US-16 |

### Kriteria Penerimaan

- [ ] Ketika halaman dibuka, maka persyaratan, tanggungan, dan biodata tampil dengan status selesai atau belum.
- [ ] Ketika ada tanggungan, maka nama unit dan cara menyelesaikannya terlihat.
- [ ] Ketika unit menandai tanggungan lunas, maka statusnya berubah saat halaman dimuat ulang.
- [ ] Ketika unit belum memasukkan data, maka tertulis "Belum ada data dari unit", bukan "Tidak ada tanggungan".
- [ ] Ketika belum ada periode yang dibuka, maka halaman tetap dapat dipakai.

## Cadangan: [US-20] Menerima Notifikasi

### User Story

Sebagai **Pengguna**, saya ingin mendapat notifikasi saat ada hal yang perlu saya tindak lanjuti, agar saya tidak ketinggalan kabar penting.

| Panel | Isi |
|---|---|
| Assignees | amirunnadhif12, fahmimubarok03, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P3-Low` |
| Sprint | Sprint 4 |
| Workstream | `Frontend Development` |
| Blocked by | – |
| Relates to | US-10, US-21 |

### Kriteria Penerimaan

- [ ] Ketika ada keputusan, pengajuan baru, atau perbaikan, maka hanya pengguna yang terkait menerima notifikasi.
- [ ] Ketika notifikasi dibuka, maka pengguna diarahkan ke halaman terkait dan notifikasi menjadi sudah dibaca.
- [ ] Ketika tiga hari lagi periode ditutup, maka mahasiswa yang belum mengirim pengajuan menerima pengingat satu kali.
- [ ] Ketika tidak ada notifikasi, maka daftar menampilkan keterangan kosong.

## Cadangan: [US-21] Membuat Pengumuman

### User Story

Sebagai **Admin**, saya ingin membagikan pengumuman langsung di aplikasi, agar mahasiswa mendapat informasi yudisium dari satu sumber resmi.

| Panel | Isi |
|---|---|
| Assignees | amirunnadhif12, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P3-Low` |
| Sprint | Sprint 4 |
| Workstream | `Frontend Development` |
| Blocked by | US-20 |
| Relates to | US-13 |

### Kriteria Penerimaan

- [ ] Ketika Admin memilih periode atau Program Studi, maka hanya mahasiswa sasaran yang melihat pengumuman.
- [ ] Ketika judul atau isi kosong, maka pengumuman tidak dapat diterbitkan.
- [ ] Ketika pengumuman ditarik, maka mahasiswa tidak lagi melihatnya.

## [QA-04] Uji Alur Penuh dan Rilis Sprint 4

Isu `Task`, jadi tidak memakai kalimat user story.

| Panel | Isi |
|---|---|
| Assignees | HildaKholifah, fahmimubarok03, Latifah254 |
| Type | `Task` |
| Labels | – |
| Priority | `P0-Critical` |
| Sprint | Sprint 4 |
| Workstream | `Quality Assurance` |
| Blocked by | US-14 sampai US-19 |
| Relates to | US-20, US-21 |

### Kriteria Penerimaan

- [ ] Alur lengkap lulus: tanggungan dicatat → dilunasi → biodata diisi → diperiksa → dikunci.
- [ ] Penghentian, pengaktifan lagi, dan pembukaan kembali unit lulus diuji tanpa merusak data pengajuan lain.
- [ ] Bug P0 dan P1 selesai sebelum demo.

---

# Sprint 5

| Isu | Developer | Assignee lain | Priority | Workstream | Ukuran | Blocked by |
|---|---|---|---|---|---|---|
| US-22 Menetapkan Hasil Sidang Yudisium | **RagilCahyadi** | fahmimubarok03, HildaKholifah, Latifah254 | P0-Critical | Backend Development | L | US-15, US-17, keputusan K6 |
| US-23 Menerbitkan SK Yudisium | **amirunnadhif12** | fahmimubarok03, HildaKholifah | P0-Critical | Backend Development | M | US-22 |
| US-24 Mengunduh Dokumen Yudisium | **RagilCahyadi** | HildaKholifah | P0-Critical | Frontend Development | S | US-23 |
| US-25 Mengunduh Laporan Periode | **amirunnadhif12** | HildaKholifah | P1-High | Backend Development | M | – |
| US-26 Mendaftar Wisuda (cadangan) | **RagilCahyadi** | HildaKholifah | P3-Low | Frontend Development | M | US-22 |
| QA-05 Uji Penerimaan dan Rilis Akhir | – | HildaKholifah, fahmimubarok03, Latifah254 | P0-Critical | Quality Assurance | M | US-22 sampai US-25 |

amirunnadhif12 memulai dari US-25 selama US-22 dikerjakan. Jumlah lulus dan ditunda pada laporan dilengkapi setelah US-22 selesai.

## [US-22] Menetapkan Hasil Sidang Yudisium

### User Story

Sebagai **Admin**, saya ingin mencatat hasil sidang yudisium setiap mahasiswa, agar status lulus benar-benar berasal dari keputusan sidang, bukan otomatis dari 6/6.

| Panel | Isi |
|---|---|
| Assignees | RagilCahyadi, fahmimubarok03, HildaKholifah, Latifah254 |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P0-Critical` |
| Sprint | Sprint 5 |
| Workstream | `Backend Development` |
| Blocked by | US-15, US-17, keputusan K6 |
| Relates to | US-23, US-25, US-26 |

### Kriteria Penerimaan

- [ ] Ketika Admin membuka daftar calon, maka hanya mahasiswa 6/6 dengan biodata Permanen yang tampil, dan dapat disaring per Program Studi.
- [ ] Ketika Admin memilih Lulus, maka tanggal kelulusan wajib diisi. Ketika memilih Ditunda, maka alasan wajib diisi.
- [ ] Ketika daftar dikunci, maka hasil tidak dapat diubah.
- [ ] Ketika daftar dibuka kembali, maka alasan wajib diisi dan tercatat di riwayat.
- [ ] Ketika daftar belum dikunci, maka mahasiswa belum melihat hasilnya.

## [US-23] Menerbitkan SK Yudisium

### User Story

Sebagai **Admin**, saya ingin menerbitkan SK yudisium lewat aplikasi, agar mahasiswa punya bukti kelulusan yang resmi.

| Panel | Isi |
|---|---|
| Assignees | amirunnadhif12, fahmimubarok03, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P0-Critical` |
| Sprint | Sprint 5 |
| Workstream | `Backend Development` |
| Blocked by | US-22 |
| Relates to | US-10, US-24 |

### Kriteria Penerimaan

- [ ] Ketika daftar kelulusan sudah dikunci, maka Admin dapat mengisi nomor dan tanggal SK serta mengunduh lampiran peserta.
- [ ] Ketika lampiran dibuat, maka isinya hanya mahasiswa berstatus Lulus pada daftar tersebut.
- [ ] Ketika nomor SK kosong, sudah dipakai, atau berkas bertanda tangan belum diunggah, maka SK tidak dapat diterbitkan.
- [ ] Ketika SK diterbitkan, maka mahasiswa yang tercantum menerima email.

## [US-24] Mengunduh Dokumen Yudisium

### User Story

Sebagai **Mahasiswa**, saya ingin mengunduh dokumen yudisium saya kapan saja, agar saya tidak perlu datang ke bagian akademik untuk memintanya.

| Panel | Isi |
|---|---|
| Assignees | RagilCahyadi, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P0-Critical` |
| Sprint | Sprint 5 |
| Workstream | `Frontend Development` |
| Blocked by | US-23 |
| Relates to | US-13 |

### Kriteria Penerimaan

- [ ] Ketika SK sudah diterbitkan, maka mahasiswa yang lulus dapat mengunduhnya.
- [ ] Ketika hasilnya Ditunda, maka mahasiswa melihat alasannya dan tidak melihat SK.
- [ ] Ketika SK belum diterbitkan, maka halaman menjelaskan tahap yang sedang berjalan.
- [ ] Ketika halaman dibuka, maka bukti pengajuan dan berkas yang pernah dikirim juga dapat diunduh.
- [ ] Ketika mahasiswa mencoba membuka dokumen milik orang lain, maka aksesnya ditolak.

## [US-25] Mengunduh Laporan Periode

### User Story

Sebagai **Admin**, saya ingin mengunduh laporan yudisium satu periode, agar saya bisa melapor ke pimpinan tanpa merekap data secara manual.

| Panel | Isi |
|---|---|
| Assignees | amirunnadhif12, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P1-High` |
| Sprint | Sprint 5 |
| Workstream | `Backend Development` |
| Blocked by | – |
| Relates to | US-22 |

### Kriteria Penerimaan

- [ ] Ketika Admin memilih periode, maka laporan menampilkan jumlah pengajuan, lulus, ditunda, ditolak, dan rata-rata lama pemeriksaan per unit.
- [ ] Ketika Admin memilih Program Studi, maka semua angka mengikuti pilihan itu.
- [ ] Ketika laporan diunduh, maka tersedia berkas Excel dan tampilan siap cetak dengan angka yang sama.
- [ ] Ketika periode tidak memiliki pengajuan, maka laporan menampilkan keterangan kosong.

## Cadangan: [US-26] Mendaftar Wisuda

### User Story

Sebagai **Mahasiswa**, saya ingin mendaftar wisuda langsung di aplikasi, agar saya tercatat sebagai peserta tanpa mengisi formulir terpisah.

| Panel | Isi |
|---|---|
| Assignees | RagilCahyadi, HildaKholifah |
| Type | `Feature` |
| Labels | `enhancement` |
| Priority | `P3-Low` |
| Sprint | Sprint 5 |
| Workstream | `Frontend Development` |
| Blocked by | US-22 |
| Relates to | US-24 |

### Kriteria Penerimaan

- [ ] Ketika status mahasiswa Lulus dan pendaftaran dibuka, maka ia dapat mendaftar satu kali.
- [ ] Ketika mahasiswa belum lulus atau kuota penuh, maka pendaftaran ditolak dengan penjelasan.
- [ ] Ketika mahasiswa membatalkan sebelum tenggat, maka kuotanya kembali tersedia.

## [QA-05] Uji Penerimaan dan Rilis Akhir

Isu `Task`, jadi tidak memakai kalimat user story.

| Panel | Isi |
|---|---|
| Assignees | HildaKholifah, fahmimubarok03, Latifah254 |
| Type | `Task` |
| Labels | – |
| Priority | `P0-Critical` |
| Sprint | Sprint 5 |
| Workstream | `Quality Assurance` |
| Blocked by | US-22 sampai US-25 |
| Relates to | US-26 |

### Kriteria Penerimaan

- [ ] Alur penuh dari pengajuan sampai unduh SK lulus diuji oleh perwakilan mahasiswa, minimal satu unit, dan Admin.
- [ ] Aplikasi diuji di Chrome, Firefox, Safari, dan ponsel fisik.
- [ ] Bug P0 dan P1 selesai. Panduan singkat per peran serta data dan naskah demo siap.

---

# Pemetaan Semua Fitur

| Peran | Fitur | Rencana |
|---|---|---|
| Mahasiswa | Beranda | Sprint 3 (US-13) |
| Mahasiswa | Pusat Perbaikan | Sprint 3 (US-08) |
| Mahasiswa | Email hasil pemeriksaan | Sprint 3 (US-10) |
| Mahasiswa | Biodata Kelulusan | Sprint 4 (US-16) |
| Mahasiswa | Tanggungan Saya dan Cek Kesiapan | Sprint 4 (US-19) |
| Mahasiswa | Dokumen Saya dan hasil kelulusan | Sprint 5 (US-24) |
| Mahasiswa | Pendaftaran wisuda | Cadangan Sprint 5 (US-26) |
| Mahasiswa | Membatalkan pengajuan sendiri | Backlog |
| Mahasiswa | Tanya Unit | Backlog |
| Verifikator | Antrean lintas periode | Sprint 3 (US-11) |
| Verifikator | Beranda Unit | Sprint 3 (US-12) |
| Verifikator | Perbandingan berkas lama dan baru | Sprint 3 (US-09) |
| Verifikator | Kelola Tanggungan | Sprint 4 (US-18) |
| Verifikator | Pemeriksaan biodata (Akademik) | Sprint 4 (US-17) |
| Verifikator | Riwayat Pemeriksaan, Panduan Unit, Statistik Unit | Backlog |
| Verifikator | Calon Lulusan Prodi (Kaprodi) | Backlog |
| Verifikator | Pertanyaan Mahasiswa | Backlog |
| Admin | Hentikan, aktifkan lagi, dan buka kembali pengajuan | Sprint 4 (US-14, US-15) |
| Semua | Notifikasi | Cadangan Sprint 4 (US-20) |
| Admin | Pengumuman | Cadangan Sprint 4 (US-21) |
| Admin | Sidang Yudisium | Sprint 5 (US-22) |
| Admin | SK Yudisium | Sprint 5 (US-23) |
| Admin | Laporan periode | Sprint 5 (US-25) |
| Admin | Kelola jadwal, kuota, dan peserta wisuda | Backlog |
| Admin | Dispensasi, Pemantauan Layanan, Data Calon Lulusan | Backlog |
| Publik | Cek keaslian SK lewat QR | Backlog |

# Backlog

Diambil hanya jika isi utama sprint sudah selesai. Urutan menunjukkan prioritas.

1. **Panduan Unit:** contoh berkas yang benar dan alasan penolakan baku, tampil saat mahasiswa mengunggah.
2. **Riwayat Pemeriksaan:** semua keputusan unit dalam satu halaman yang bisa dicari.
3. **Dispensasi:** perpanjangan tenggat per mahasiswa dengan alasan.
4. **Pemantauan Layanan:** batas waktu tiap unit, pengingat, dan pengalihan ke petugas lain.
5. **Data Calon Lulusan:** impor IPK, SKS, dan tanggal lulus sidang.
6. **Calon Lulusan Prodi:** mahasiswa yang siap, tertahan, atau belum mengajukan.
7. **Cek keaslian SK:** halaman publik lewat QR dengan data seminimal mungkin.
8. **Statistik Unit:** lama proses dan persyaratan yang paling sering ditolak.
9. **Tanya Unit:** percakapan per persyaratan. Perlu kesediaan petugas untuk membalas.

10. **Batalkan pengajuan sendiri:** mahasiswa membatalkan pengajuannya tanpa menunggu Admin.
11. **Kelola wisuda:** Admin mengatur jadwal dan kuota, serta mengekspor peserta. Wajib diambil bila US-26 dikerjakan.

Tambahan baru untuk memperkaya proyek:

12. **Tambah ke kalender:** tenggat periode dan jadwal sidang dalam berkas `.ics`.
13. **Peringatan berkas:** beri tahu mahasiswa bila berkas rusak, terkunci kata sandi, atau sama dengan yang ditolak.
14. **Salin persyaratan:** Admin memakai ulang persyaratan periode sebelumnya.
15. **Ringkasan email petugas:** daftar pengajuan menunggu setiap awal minggu.
16. **Kuesioner Pra-Tracer Study:** tautan dan status pengisian di Cek Kesiapan.
17. **Pusat Bantuan:** pertanyaan umum dan kontak tiap unit.
18. **Catatan akses data pribadi:** siapa yang membuka biodata mahasiswa dan kapan.
19. **Aturan penyimpanan:** berapa lama berkas lama disimpan dan siapa yang boleh menghapusnya.

# Keputusan yang Perlu Ditanyakan ke Dosen

| Kode | Pertanyaan | Dibutuhkan sebelum |
|---|---|---|
| K1 | Bolehkah revisi dilanjutkan setelah periode ditutup? | Sprint 3 |
| K2 | Bolehkah mahasiswa mengajukan lagi pada periode yang sama setelah pengajuannya ditutup? | Sprint 4 |
| K3 | Siapa yang boleh membuka kembali pengajuan 6/6? | Sprint 4 |
| K4 | Apakah aplikasi ini menggantikan atau melengkapi form Yudisium SIAKAD? | Sprint 4 |
| K5 | Apakah unit bersedia mengisi atau mengimpor data tanggungan? | Sprint 4 |
| K6 | Siapa yang menetapkan kelulusan, dan apakah SK dibuat per periode atau per mahasiswa? | Sprint 5 |
