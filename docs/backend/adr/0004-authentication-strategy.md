# ADR 0004 — Better Auth untuk kredensial dan mekanisme autentikasi

Status: Disetujui dengan syarat integrasi.

## Konteks dan masalah

Aplikasi membutuhkan Sign Up, kredensial, Google, linking eksplisit, dan sesi database.

## Alternatif

Better Auth, Auth.js dengan pengelolaan kredensial aplikasi, atau pustaka OIDC dan sesi yang dikelola aplikasi.

## Keputusan

Gunakan Better Auth dengan adapter PostgreSQL melalui Drizzle, di balik kontrak HTTP aplikasi.

## Alasan

Better Auth menyediakan kredensial, akun eksternal, dan sesi yang dibutuhkan. Kontrak aplikasi tetap konsisten.

## Trade-off dan konsekuensi

Versi harus dipin setelah jalur OIDC membuktikan validasi signature, nonce, email terverifikasi sebelum mutasi, state sekali pakai, linking dengan sesi pemrakarsa, retensi minimum token Google, penutupan endpoint lain, serta transaksi akun. Tinjau ulang library bila syarat tidak dapat dipenuhi.

Kembali ke [arsitektur](../architecture.md) dan [indeks ADR](README.md).
