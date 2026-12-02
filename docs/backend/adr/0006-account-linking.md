# ADR 0006 — Linking eksplisit dengan pembuktian ulang

Status: Disetujui untuk rancangan.

## Konteks dan masalah

AC 8 mengharuskan linking ke akun lama. Email provider yang cocok saja menyisakan risiko pengambilalihan.

## Alternatif

Linking implisit berdasarkan email, linking terbatas berdasarkan provider, atau linking eksplisit untuk seluruh role.

## Keputusan

Untuk pertama kali, pengguna masuk lokal, membuktikan ulang password, dan mengonfirmasi Google. Berlaku juga untuk staf yang diprovisioning.

## Alasan

Memenuhi kebutuhan menyatukan akun sambil menjaga role, unit, dan bukti kepemilikan.

## Trade-off dan konsekuensi

Pengguna menjalani langkah tambahan. Provisioning staf perlu jalur penyerahan kredensial dan penanganan benturan. Identitas Google ditaruh di auth_accounts, dengan satu Google per akun lokal.

Kembali ke [arsitektur](../architecture.md) dan [indeks ADR](README.md).
