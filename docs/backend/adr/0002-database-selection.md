# ADR 0002 — PostgreSQL sebagai database

Status: Disetujui untuk rancangan.

## Konteks dan masalah

Identitas, akun, dan sesi membutuhkan keunikan, integritas referensial, dan transaksi.

## Alternatif

PostgreSQL, MySQL jika telah digunakan tim, atau SQLite untuk lingkungan lokal.

## Keputusan

Gunakan PostgreSQL untuk satu database bersama.

## Alasan

Constraint tingkat database dan transaksi memenuhi kebutuhan konkurensi. Penyimpanan sesi bersama mendukung pencabutan lintas instance.

## Trade-off dan konsekuensi

Tim perlu menyiapkan koneksi, backup, dan pemulihan. Versi, provider, dan biaya mengikuti hosting.

Kembali ke [arsitektur](../architecture.md) dan [indeks ADR](README.md).
