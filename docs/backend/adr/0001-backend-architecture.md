# ADR 0001 — Backend dalam Next.js

Status: Disetujui untuk rancangan.

## Konteks dan masalah

App Router sudah tersedia. Tim membutuhkan API yang dapat dipakai frontend dengan cookie dan deployment terukur.

## Alternatif

Next.js Route Handlers atau backend Node.js/TypeScript terpisah.

## Keputusan

Gunakan Route Handlers pada runtime Node.js. Letakkan policy dan akses data di modul server.

## Alasan

Satu origin dan deployment aplikasi menyederhanakan integrasi dengan frontend.

## Trade-off dan konsekuensi

Deployment membutuhkan runtime Node.js dan koneksi PostgreSQL. Pemisahan layak bila kebutuhan klien atau skala independen terbukti.

Kembali ke [arsitektur](../architecture.md) dan [indeks ADR](README.md).
