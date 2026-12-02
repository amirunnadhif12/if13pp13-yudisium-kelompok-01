# Arsitektur backend

## Baseline repository

Audit menemukan App Router di `src/app`, Next.js 16.4.6, React 19.3.0, TypeScript 5.9.3, Tailwind CSS 4.3.3, dan shadcn/ui 4.23.1, sesuai manifest, lockfile npm v3, dan paket lokal. Script dev dan build memakai Webpack. Konfigurasi mengaktifkan `cacheComponents` dan `partialPrefetching`. Halaman awal, komponen Button, dan token CSS tersedia. API aplikasi, database, ORM, konfigurasi OAuth, dan sesi belum tersedia di checkout yang diaudit.

## Rancangan yang disetujui

Browser dan API berbagi satu origin. Route Handlers berjalan pada runtime Node.js. Handler menerjemahkan HTTP ke layanan autentikasi, profil, atau akses resource. Layanan menjalankan aturan bisnis dan memakai akses data server untuk membaca sesi, role, unit, serta pemilik. Better Auth menangani mekanisme autentikasi yang lulus syarat integrasi. Drizzle mengakses satu database PostgreSQL dan menjadi pemilik definisi serta perubahan skema. Google OIDC hanya dipanggil untuk autentikasi dan linking.

| Komponen | Tanggung jawab |
|---|---|
| Route Handlers | Validasi format request, origin, pembatasan percobaan, autentikasi/otorisasi, dan pemetaan respons sesuai OpenAPI |
| Auth adapter dan layanan | Kredensial, identitas provider, pembuktian ulang, transaksi OAuth, sesi, cookie |
| Policy dan akses data | Izin per tindakan, pembatasan query, DTO yang boleh tampil, transaksi dan constraint |
| Server Components dan Proxy opsional | Pengalihan navigasi. Setiap pembacaan atau perubahan data tetap melalui pemeriksaan server. |
| PostgreSQL | Identitas kanonis, integritas akun, data profil, sesi, dan state verifikasi |
| Operator | Provisioning awal, pengaturan secret dan OAuth, rotasi serta akses database, backup dan pemulihan |

DTO privat dan izin dibaca per request. Data personal, respons autentikasi, dan callback memakai `Cache-Control: no-store`. Shell statis boleh diprefetch. Pembacaan sesi dan data individu harus berada di jalur per request, termasuk pada halaman yang memakai Cache Components. Server Components memakai layanan server langsung dengan pemeriksaan yang sama seperti API. Browser menggunakan kontrak publik; rute bawaan library dibatasi dengan daftar operasi yang diizinkan.

## Operasi dan batas evolusi

Hosting membutuhkan runtime Next.js, TLS, koneksi PostgreSQL berizin minimum, dan URI callback per lingkungan. Gunakan pooling koneksi sesuai karakter hosting. Tetapkan backup, pemulihan, dan retensi log sebelum penggunaan data nyata. Database menyimpan sesi bersama untuk setiap instance aplikasi. Beban awal ditangani melalui indeks yang sesuai dan pengukuran query. Target kapasitas serta SLA mengikuti kebutuhan yang dikonfirmasi tim.

Arsitektur terpisah memberi siklus rilis dan skala independen dengan biaya jaringan dan operasi tambahan. Evaluasi kembali bila ada klien eksternal, kebutuhan isolasi runtime, atau kapasitas yang terukur. Lihat [ADR backend](adr/0001-backend-architecture.md).

[Next.js Backend for Frontend](https://nextjs.org/docs/app/guides/backend-for-frontend) · [Next.js Authentication](https://nextjs.org/docs/app/guides/authentication)
