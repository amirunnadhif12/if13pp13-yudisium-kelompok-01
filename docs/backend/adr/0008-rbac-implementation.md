# ADR 0008 — RBAC server dengan atribut unit dan kepemilikan

Status: Disetujui untuk rancangan.

## Konteks dan masalah

Tiga role, enam unit, satu unit per Verifikator, dan kepemilikan berkas perlu diperiksa bersama.

## Alternatif

Policy eksplisit di server atau model permission dan assignment dinamis.

## Keputusan

Gunakan policy eksplisit di server. Cakupan Kaprodi juga mengikuti assignment Program Studi. Admin mendapat izin pemantauan lintas pendaftar.

## Alasan

Aturan mengikuti lingkup US-01 dan dapat ditelusuri ke resource. Backend mengontrol akses list, detail, dan mutasi.

## Trade-off dan konsekuensi

Assignment Kaprodi dan izin Admin tambahan masih perlu sumber resmi serta definisi tindakan. Sampai tersedia, policy menolak akses yang belum dapat dibuktikan.

Kembali ke [arsitektur](../architecture.md) dan [indeks ADR](README.md).
