# ADR 0003 — Drizzle ORM

Status: Disetujui untuk rancangan.

## Konteks dan masalah

Tim membutuhkan definisi skema TypeScript dan kendali terhadap constraint.

## Alternatif

Drizzle, Prisma, atau SQL langsung.

## Keputusan

Gunakan Drizzle dan adapter Better Auth untuk PostgreSQL, setelah versi kompatibel dikonfirmasi.

## Alasan

Model bertipe, constraint eksplisit, dan integrasi adapter mengurangi pekerjaan pemetaan.

## Trade-off dan konsekuensi

Drizzle menjadi pemilik perubahan skema. Tim perlu meninjau SQL yang dihasilkan dan pemetaan constraint adapter.

Kembali ke [arsitektur](../architecture.md) dan [indeks ADR](README.md).
