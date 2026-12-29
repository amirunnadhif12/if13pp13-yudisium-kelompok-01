### [US-07] Melihat Daftar Pengajuan Yudisium oleh Verifikator

## Deskripsi

User Story ini menyediakan halaman antrean dan pemeriksaan pengajuan yudisium pada **Portal Verifikator** (/dashboard/verifikator/{unit}). Verifikator dapat melihat daftar pengajuan mahasiswa sesuai unit penugasannya (khusus Kaprodi tersaring otomatis sesuai Program Studi penugasan), mencari dan memfilter status, memeriksa berkas unit terkait, serta mengambil keputusan **Disetujui** atau **Ditolak** (wajib menyertakan alasan) yang langsung tercatat ke riwayat keputusan (#129).

## User Story

Sebagai **Verifikator** pada unit yang ditugaskan, saya ingin melihat daftar antrean pengajuan yudisium sesuai cakupan unit saya, memeriksa berkas terkait, serta menyetujui atau menolak pengajuan dengan alasan yang jelas, agar status kelulusan persyaratan mahasiswa tercatat akurat dan dapat ditelusuri.

## Dependensi

- Penugasan Unit Verifikator & Program Studi Kaprodi (#126)
- [US-05] Mengisi dan Mengirim Pengajuan Yudisium (#139)
- [US-06] Membuat Daftar Verifikasi untuk Setiap Unit (#140)
- Layanan pencatatan riwayat 
ecordVerifierDecision (#129)

## Alur Utama

1. Verifikator masuk ke /dashboard/verifikator/{unit}.
2. Sistem menampilkan daftar pengajuan mahasiswa dalam cakupan unitnya (khusus Kaprodi tersaring menurut TerifierStudyProgramCode) beserta filter status (menunggu, disetujui, ditolak), pencarian Nama/NIM, status tindakan, dan lama hari menunggu.
3. Verifikator memilih salah satu pengajuan untuk membuka detail checklist & berkas khusus unitnya.
4. Verifikator meninjau berkas lalu memilih **Setujui** (catatan opsional) atau **Tolak** (alasan wajib diisi) dengan dialog konfirmasi.
5. Backend memanggil 
ecordVerifierDecision, memperbarui status unit, menambah baris *append-only* ke application_verification_events, dan menandai pengajuan lengkap apabila seluruh 6/6 unit menyetujui.

## Sub-issue

1. **Implementasi API Daftar Antrean, Detail, dan Keputusan Pengajuan Verifikator**
2. **Implementasi UI Daftar Pengajuan dan Tindakan Verifikasi pada Portal Verifikator**

## Kriteria Penerimaan

- [ ] Verifikator hanya dapat melihat daftar pengajuan, membuka berkas, dan memutus pengajuan untuk unit penugasannya; khusus Kaprodi hanya untuk mahasiswa dari Program Studi yang ditugaskan (403 untuk akses lintas unit/Prodi).
- [ ] Daftar antrean mendukung pencarian Nama/NIM, filter status, serta menampilkan indikator sudah/belum diverifikasi dan jumlah hari menunggu.
- [ ] Keputusan **Tolak** tanpa alasan ditolak di UI dan API (422 VALIDATION_ERROR).
- [ ] Setiap keputusan yang disimpan langsung memperbarui status unit, menambah catatan baru di Riwayat Keputusan Admin (#129), dan memperbarui statistik Dashboard Admin (#136).
- [ ] Pengajuan otomatis berstatus keseluruhan lengkap hanya setelah seluruh 6/6 unit menyetujui.

## Definition of Done

Alur end-to-end Mahasiswa → Verifikator → Admin berjalan di browser dan integration test, RBAC lintas 6 unit & Kaprodi teruji, kontrak OpenAPI/Scalar lengkap, serta 	ypecheck, lint, dan build lulus.