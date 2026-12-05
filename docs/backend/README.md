# US-01 — Spesifikasi backend

Status: rancangan disetujui untuk didokumentasikan. Dokumen ini menjadi bahan review Sub-Issue dan acuan implementasi berikutnya.

## Mulai dari sini

| Dokumen | Isi |
|---|---|
| [Arsitektur](architecture.md) | Struktur runtime, keputusan teknologi, dengan batas tanggung jawab setiap komponen |
| [Desain database](database-design.md) | ERD, kamus data, relasi, constraint, indeks, dan batas transaksi |
| [Kontrak API](api-contract.yaml) | OpenAPI 3.1, skema request/response, dan kode error |
| [Walkthrough pengujian Scalar](scalar-testing-walkthrough.md) | Setup lokal, langkah uji untuk System Analyst, hasil yang diharapkan, dan format bukti |
| [Integrasi autentikasi #107](auth-integration-107.md) | Test case, bukti regresi, dan matriks akses tiga role serta enam unit |
| [Autentikasi](authentication.md) | Kredensial, Google OIDC, linking, onboarding, provisioning, dan sesi |
| [Matriks RBAC](rbac-matrix.md) | Permission, unit, pemilik, prasyarat, dan tujuan navigasi |
| [Desain keamanan](security-design.md) | Risiko, mitigasi, penanggung jawab, dan skenario penerimaan |
| [ADR](adr/README.md) | Keputusan, alternatif, dan konsekuensi |

## Traceability

| Sumber | Cakupan |
|---|---|
| [Parent Issue AC 1–5, 10, 18](../ParrentIssue.md#acceptance-criteria) | Kontrak pendaftaran dan login, input publik, role bawaan, email unik, status error. Tampilan UI dan integrasi berada di sub-issue masing-masing. |
| Parent AC 6–9 | Onboarding semua Mahasiswa, keunikan NIM, Google OIDC, linking eksplisit dan perlindungan role/unit. |
| Parent AC 11–17 | Provisioning, enam unit, redirect, scope Admin, dan kontrol akses server. |
| Parent AC 19–21 | Siklus sesi, Logout, dan skenario penerimaan lintas role/unit. Eksekusi runtime mengikuti implementasi. |
| [Sub-Issue AC 1–2, 5](../taskIssue.md#acceptance-criteria) | Desain database dan constraint role, unit, email, NIM serta Google subject. |
| Sub-Issue AC 3–4, 8–9 | OpenAPI, alur OAuth/linking, sesi serta penanganan konflik identitas. |
| Sub-Issue AC 6–7 | Matriks role dan enam unit. |
| Sub-Issue AC 10 | Persetujuan rancangan diberikan sebelum penulisan. Review akhir atas dokumen ini masih terbuka. |

## Keputusan yang masih terbuka

| Keputusan | Default untuk rancangan sekarang |
|---|---|
| Format NIM resmi dan sumber yang membuktikan kepemilikan NIM | Kontrak menerima NIM sebagai teks. Gunakan data sintetis sampai pemilik data menyetujui bukti identitas dan sumber resmi NIM. Program Studi mengikuti [katalog bersama](../../src/lib/study-programs.ts). |
| Verifikasi kepemilikan email lokal | Kredensial lokal dapat digunakan pada baseline. Verifikasi email lokal untuk data nyata memerlukan keputusan dan kanal pengiriman tersendiri. Klaim verified dari Google tunduk pada aturan OAuth. |
| Koreksi nama, NIM atau Program Studi setelah onboarding | Perubahan mandiri ditolak setelah profil lengkap. Prosedur koreksi membutuhkan otorisasi dan sumber bukti yang ditetapkan tim. |
| Cara penyerahan kredensial staf | Baseline memakai provisioning internal dan penyerahan kredensial melalui kanal aman. Pemilik operasional, masa berlaku kredensial awal, rotasi, dan recovery belum ditetapkan. |
| Pemetaan Kaprodi ke Program Studi dan izin Admin tambahan | Kaprodi dibatasi ke Program Studi yang ditugaskan. Sumber assignment masih perlu ditetapkan. Admin dapat memantau pendaftar lintas unit. Akses isi berkas dan perubahan data ditolak sampai diizinkan. |
| Target hosting dan versi integrasi | Next.js Node.js dan PostgreSQL. Pin versi Drizzle, Better Auth, dan adapter setelah memeriksa syarat integrasi pada [ADR 0004](adr/0004-authentication-strategy.md). |
