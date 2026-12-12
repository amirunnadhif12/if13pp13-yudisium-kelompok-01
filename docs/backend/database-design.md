# Desain database

Nama tabel fisik di bawah adalah nama spesifikasi. Petakan model dan kolom adapter Better Auth secara eksplisit pada versi yang dipilih. Kamus ini mendefinisikan data aplikasi dan kebutuhan adapter yang diketahui.

```mermaid
erDiagram
    USERS ||--o{ AUTH_ACCOUNTS : memiliki
    USERS ||--o{ SESSIONS : memiliki

    USERS {
        text id PK
        text email UK
        text name
        text role
        text verifier_unit
        text nim UK
        text study_program_code
    }
    AUTH_ACCOUNTS {
        text id PK
        text user_id FK
        text provider_id
        text account_id
        text password_hash
    }
    SESSIONS {
        text id PK
        text user_id FK
        text token UK
        timestamptz expires_at
    }
    AUTH_VERIFICATIONS {
        text id PK
        text identifier
        text value
        timestamptz expires_at
    }
```

`auth_verifications` menyimpan data sementara. Hubungan proses linking dengan akun dan sesi dibuktikan saat callback menggunakan state terlindungi. Setiap akun dan sesi memiliki satu user. Satu user dapat memiliki satu kredensial lokal dan satu identitas Google serta beberapa sesi.

## Kamus data

`NN` berarti NOT NULL. Default kosong untuk kolom NN berarti nilai harus diisi oleh server/adapter.

| Tabel | Kolom | Tipe | Nullable / default | Aturan |
|---|---|---|---|---|
| Semua tabel | `id` | text | NN / ID acak dari server/adapter | PK |
| Semua tabel | `created_at`, `updated_at` | timestamptz | NN / waktu pembuatan | Waktu UTC, `updated_at` diubah oleh aplikasi/adapter |
| users | `email` | text | NN | Unik dan kanonis. Maks. 254 karakter. |
| users | `name` | text | NN | Nama tampilan. Setelah onboarding, menyimpan nama yang dikonfirmasi Mahasiswa. 1–120 karakter setelah trim. |
| users | `email_verified` | boolean | NN / false | Status yang diisi auth service, dengan semantik provider sesuai alur yang disetujui. |
| users | `email_verification_required` | boolean | NN / false | Pendaftaran publik baru menetapkan `true`. Backend menolak sesi sampai `email_verified = true`. |
| users | `image` | text | NULL | Kolom opsional adapter, tanpa ekspos di API US-01. |
| users | `role` | text | NN / mahasiswa | mahasiswa, verifikator, admin |
| users | `verifier_unit` | text | NULL | Tepat satu unit untuk Verifikator |
| users | `nim` | text | NULL | Unik untuk nilai terisi, format resmi menunggu konfirmasi |
| users | `study_program_code` | text | NULL | Kode dari daftar yang disetujui, peka huruf besar/kecil |
| auth_accounts | `user_id` | text | NN | FK ke users.id |
| auth_accounts | `provider_id`, `account_id` | text | NN | credential dengan account_id = user_id atau google dengan account_id = sub |
| auth_accounts | `password_hash` | text | NULL | Wajib untuk credential, kosong untuk google |
| auth_accounts | `access_token`, `refresh_token`, `id_token`, `scope` | text | NULL | Kolom kompatibilitas bila diwajibkan adapter. Token Google dibiarkan kosong pada profil integrasi ini. |
| auth_accounts | `access_token_expires_at`, `refresh_token_expires_at` | timestamptz | NULL | Ikuti kebutuhan pemetaan adapter. |
| sessions | `user_id` | text | NN | FK ke users.id |
| sessions | `token` | text | NN | Token sesi acak dan unik. Perlakukan penyimpanan adapter sebagai secret. |
| sessions | `expires_at` | timestamptz | NN | Pembuatan sesi + 8 jam. |
| sessions | `ip_address`, `user_agent` | text | NULL | Metadata opsional. Aktifkan bila kebutuhan dan retensi disetujui. |
| auth_verifications | `identifier`, `value` | text | NN | Referensi challenge dan data sementara terlindungi. |
| auth_verifications | `expires_at` | timestamptz | NN | TTL milik alur, 10 menit untuk state OAuth dan 5 menit untuk HMAC kode email. |

## Constraint dan indeks

| Nama | Definisi |
|---|---|
| users_email_unique | UNIQUE(email). Trim dan huruf kecil sebelum lookup maupun penulisan. Simpan bentuk kanonis secara konsisten. Alias titik dan tanda plus tetap dipertahankan. |
| users_nim_unique | UNIQUE(nim), dengan semantik NULL standar PostgreSQL agar akun yang belum onboarding dapat hidup bersamaan. |
| users_role_unit_check | `role IN ('mahasiswa','verifikator','admin') AND ((role = 'verifikator' AND verifier_unit IS NOT NULL AND verifier_unit IN ('perpustakaan','akademik','kaprodi','keuangan','laboratorium','kemahasiswaan')) OR (role <> 'verifikator' AND verifier_unit IS NULL))`. |
| users_profile_check | `(nim IS NULL AND study_program_code IS NULL) OR (role = 'mahasiswa' AND nim IS NOT NULL AND study_program_code IS NOT NULL)`. Nama wajib dan panjangnya divalidasi pada semua jalur penulisan. |
| auth_accounts_provider_account_unique | UNIQUE(provider_id, account_id), termasuk keunikan Google sub global dalam namespace Google. |
| auth_accounts_user_provider_unique | UNIQUE(user_id, provider_id), sekaligus indeks lookup metode akun. |
| auth_accounts_credential_check | `(provider_id = 'credential' AND account_id = user_id AND password_hash IS NOT NULL) OR (provider_id = 'google' AND password_hash IS NULL)`. |
| sessions_token_unique | UNIQUE(token), dipakai untuk lookup dan pencabutan sesi aktif. |
| Indeks tambahan | `sessions(user_id)`, `sessions(expires_at)`, `auth_verifications(identifier)`, `auth_verifications(expires_at)`. |
| Foreign key | `auth_accounts.user_id → users.id` dan `sessions.user_id → users.id`, dengan `ON DELETE RESTRICT`. Penghapusan permanen membutuhkan aturan retensi dan pembersihan anak yang eksplisit. |

## Transaksi dan derivasi

- Account Linking menggunakan `auth_accounts`. Kolom Google ID langsung di users lebih ringkas bila hanya ada satu metode tambahan. Model adapter sudah membutuhkan tabel metode masuk, sehingga menyimpan Google sub di sana menghindari penyimpanan ganda.
- Pembuatan user dan metode autentikasi dilakukan dalam satu transaksi. Benturan keunikan dibaca ulang untuk menentukan konflik atau tautan yang sudah ada. Session diterbitkan setelah data akun berhasil disimpan.
- Linking memeriksa kecocokan sesi, user, email, dan sub sebelum menulis. Tautan yang sama untuk user yang sama dapat diperlakukan sebagai hasil sukses. Benturan dengan user atau Google account lain dipetakan ke error kontrak. Penulisan linking hanya menyentuh metode autentikasi.
- Onboarding mengunci baris pengguna sebelum memeriksa kelengkapan profil. Nama, NIM, dan Program Studi ditulis atomik. Pengiriman ulang setelah profil lengkap menghasilkan `409 PROFILE_ALREADY_COMPLETED`. NIM disimpan sebagai teks agar nol di depan tetap ada.
- `profileComplete` hanya bermakna untuk Mahasiswa. Nama valid diwajibkan pada akun. Profil lengkap diturunkan dari pasangan NIM dan Program Studi yang sudah diisi melalui onboarding. Program Studi divalidasi oleh layanan terhadap daftar yang disetujui. Pemetaan Kaprodi dan model berkas mengikuti spesifikasi domain resource.
- Cleanup menghapus sesi dan verification state kedaluwarsa. Umur sesi tetap ditentukan dari `expires_at` meskipun cleanup tertunda. Konsumsi state OAuth terjadi sekali secara atomik.

[PostgreSQL Constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) · [Drizzle Constraints](https://orm.drizzle.team/docs/indexes-constraints) · [Better Auth Core Schema](https://better-auth.com/docs/concepts/database#core-schema)
