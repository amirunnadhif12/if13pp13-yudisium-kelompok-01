# ADR 0007 — Sesi PostgreSQL dan cookie

Status: Disetujui untuk rancangan.

## Konteks dan masalah

Logout wajib membuat sesi aktif tidak dapat dipakai lagi.

## Alternatif

Sesi database atau JWT dengan refresh dan pencabutan.

## Keputusan

Sesi database, cookie aman, masa berlaku tetap delapan jam, tanpa cookie cache sesi atau refresh otomatis.

## Alasan

Pemeriksaan server langsung menyederhanakan pencabutan dan pembacaan role/unit terbaru.

## Trade-off dan konsekuensi

Setiap permintaan privat membutuhkan lookup sesi. Logout berpengaruh pada sesi pemanggil dan cleanup menghapus baris kedaluwarsa.

Kembali ke [arsitektur](../architecture.md) dan [indeks ADR](README.md).
