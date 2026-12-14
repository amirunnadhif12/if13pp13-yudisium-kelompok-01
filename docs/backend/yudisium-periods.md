# Periode Yudisium

Admin membuat periode dengan kode unik, tanggal dan jam mulai, serta tanggal dan jam selesai dalam WIB. Waktu selesai harus setelah waktu mulai. Periode baru berstatus tertutup sampai Admin mengaktifkan penerimaan melalui dialog konfirmasi.

Untuk periode yang diaktifkan, statusnya **Terjadwal** sebelum waktu mulai, **Terbuka** sejak waktu mulai hingga sebelum waktu selesai, dan **Tertutup** tepat saat waktu selesai. Admin dapat menutup penerimaan lebih awal atau mengubah jadwal. Jadwal baru berlaku begitu disimpan. Perubahan jadwal mempertahankan pilihan aktif atau nonaktif. Periode lama tetap dapat memakai batas waktu yang sudah tersimpan, termasuk jadwal yang belum diisi. Admin dapat melengkapinya melalui **Ubah jadwal**.

Waktu penutupan berlaku untuk pengajuan baru dan revisi. Riwayat pengajuan dan status unit tetap tersedia di Pemantauan Pengajuan.

Daftar Admin diurutkan berdasarkan waktu mulai terbaru, dengan periode tanpa waktu mulai di bagian akhir. Respons menyertakan total periode untuk paginasi 20 baris. Badge menampilkan status penerimaan saat itu. Jadwal yang belum dimulai tetap tertutup walaupun Admin sudah mengaktifkannya.

Portal Mahasiswa menampilkan apakah ada periode yang sedang menerima pengajuan baru dan revisi. Status di portal dapat berubah kapan saja. Keputusan menerima pengiriman memakai pemeriksaan periode di backend pada saat transaksi.

## Integrasi formulir Mahasiswa

Setelah formulir FR-01 dan unggahan resmi tersedia, handler pengiriman mengambil ID Mahasiswa dari sesi dan memvalidasi kelengkapan formulir beserta berkas sebelum memanggil `submitApplication` dari `src/server/yudisium/submission.ts`. Setiap pengiriman memilih periode secara eksplisit. Layanan memeriksa lagi akun Mahasiswa, memeriksa status periode di dalam transaksi, lalu menyimpan pengajuan dan item pemeriksaan setiap unit secara atomik.

Handler revisi yang akan datang harus memanggil `requireOpenYudisiumPeriod(tx, periodId, "revision")` dalam transaksi penyimpanan revisi. Ambil `periodId` dari pengajuan milik Mahasiswa yang terautentikasi. Periode tertutup menghasilkan `YUDISIUM_REVISION_CLOSED`.

Pemeriksaan periode menahan lock baris sampai transaksi selesai. Backend membaca waktu database setelah lock diperoleh agar waktu tunggu lock ikut diperhitungkan. Constraint unik `(student_id, period_id)` membatasi satu pengajuan per Mahasiswa per periode. Pengiriman ganda menghasilkan `YUDISIUM_APPLICATION_EXISTS`. Jadwal memakai kolom yang sudah tersedia pada skema.
