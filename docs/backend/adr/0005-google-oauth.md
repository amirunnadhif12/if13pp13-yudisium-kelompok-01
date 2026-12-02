# ADR 0005 — Google OpenID Connect dengan Authorization Code

Status: Disetujui untuk rancangan.

## Konteks dan masalah

Sign In Google tersedia tanpa pembatasan domain kampus. Aplikasi perlu membuktikan identitas provider di server.

## Alternatif

Authorization Code dengan PKCE atau jalur ID token langsung dari browser.

## Keputusan

Gunakan Authorization Code dengan PKCE S256, state browser sekali pakai, nonce, dan callback persis per lingkungan.

## Alasan

Backend memegang verifikasi identitas dan menentukan akun lokal dari Google sub.

## Trade-off dan konsekuensi

Tim perlu konfigurasi Google per lingkungan, pengelolaan secret, dan respons kegagalan callback.

Kembali ke [arsitektur](../architecture.md) dan [indeks ADR](README.md).
