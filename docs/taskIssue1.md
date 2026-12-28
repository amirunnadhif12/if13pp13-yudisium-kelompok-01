## Deskripsi
Menyediakan endpoint backend bagi Verifikator unit untuk melihat daftar antrean pengajuan sesuai cakupan unit (dan Program Studi untuk Kaprodi), membuka detail pengajuan, serta mengirim keputusan **Disetujui** atau **Ditolak** (wajib alasan) melalui `recordVerifierDecision`.

## Kriteria Penerimaan
- [ ] `GET /api/verifiers/applications` hanya mengembalikan pengajuan sesuai `verifierUnit` (dan `verifierStudyProgramCode` untuk Kaprodi), mendukung pencarian Nama/NIM, filter status (`menunggu`, `disetujui`, `ditolak`), serta menyertakan status tindakan & `waitingDays`.
- [ ] `GET /api/verifiers/applications/detail?applicationId=...` mengembalikan detail mahasiswa, berkas unit terkait, dan riwayat keputusan unit terkait (`403` untuk lintas unit/Prodi, `404` jika tidak ada).
- [ ] `POST /api/verifiers/applications/decision` membungkus `recordVerifierDecision` (`#129`), mewajibkan alasan saat `ditolak` (`422`), mencatat riwayat *append-only*, dan memperbarui `completedAt` saat 6/6 unit setuju.
- [ ] Terdaftar di `auth-docs.ts` dan `docs/backend/api-contract.yaml`, serta lulus uji backend.