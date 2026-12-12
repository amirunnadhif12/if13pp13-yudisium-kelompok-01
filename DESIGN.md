---
version: alpha
name: SIYudisium UISI
description: "Rancangan UI terang untuk pengajuan yudisium dan wisuda, dengan jalur navigasi merah dan area kerja putih hangat."
colors:
  primary: "#B52237"
  primary-hover: "#951C2E"
  on-primary: "#FFFFFF"
  selection-surface: "#F0EBE4"
  secondary: "#EEE8E0"
  on-secondary: "#4A3F35"
  accent: "#096C60"
  accent-surface: "#E3F3EF"
  background: "#F7F5F1"
  surface: "#FFFEFB"
  hairline: "#E1DBD3"
  control-border: "#81776C"
  text: "#231F1C"
  text-muted: "#5D554D"
  focus-ring-rail: "#FFFFFF"
  focus-ring-light: "#52647B"
  waiting-text: "#374151"
  waiting-surface: "#F1F3F5"
  verified-text: "#166534"
  verified-surface: "#EAF6EE"
  revision-text: "#92400E"
  revision-surface: "#FFF4DF"
  rejected-text: "#8F1D2C"
  rejected-surface: "#FDEFF1"
typography:
  auth-heading:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "1.75rem"
    lineHeight: "2.25rem"
    fontWeight: 650
    letterSpacing: "-0.02em"
  workspace-heading:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "1.5rem"
    lineHeight: "2rem"
    fontWeight: 650
    letterSpacing: "-0.015em"
  section-heading:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "1.125rem"
    lineHeight: "1.5rem"
    fontWeight: 600
  workspace-section-heading:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "1rem"
    lineHeight: "1.5rem"
    fontWeight: 600
  form-body:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "1rem"
    lineHeight: "1.5rem"
    fontWeight: 400
  body:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    lineHeight: "1.25rem"
    fontWeight: 400
  label:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    lineHeight: "1.25rem"
    fontWeight: 600
  table-heading:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "0.8125rem"
    lineHeight: "1.25rem"
    fontWeight: 600
  caption:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "0.8125rem"
    lineHeight: "1.25rem"
    fontWeight: 400
  identifier:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "0.8125rem"
    lineHeight: "1.25rem"
    fontWeight: 400
rounded:
  status: "4px"
  control: "6px"
  panel: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
  3xl: "48px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "12px 16px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.on-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "12px 16px"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.form-body}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  navigation-rail:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    width: "64px"
  table-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    padding: "12px 16px"
  table-row-selected:
    backgroundColor: "{colors.selection-surface}"
  priority-notice:
    backgroundColor: "{colors.accent-surface}"
    textColor: "{colors.accent}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
---

# Design System SIYudisium

## Overview

Dokumen ini menetapkan arah rombak UI SIYudisium UISI. Token di atas menjadi acuan implementasi visual. Kontrak aplikasi dan matriks RBAC menentukan alur serta hak akses.

SIYudisium memakai **light mode** dengan kanvas putih hangat dan tipografi tajam. Di dalam portal, jalur navigasi merah yang ramping memberi identitas pada seluruh ruang kerja. Form Mahasiswa memakai header ringan dan satu kolom, sedangkan ruang kerja Verifikator mendukung pemindaian antrean dan pembacaan detail secara berdampingan.

Prinsip ketelitian spasi, garis pemisah, dan penggunaan aksen diadaptasi dari [referensi Linear](public/assets/linear-reference/design-linear.md). Gunakan [aset identitas SIYudisium](public/assets/logo-siyudisium.svg) sebagai rujukan logo. Akses dan cakupan data mengikuti [matriks RBAC](docs/backend/rbac-matrix.md).

## Colors

- **Primary.** Gunakan merah untuk jalur navigasi portal dan satu tindakan utama per konteks, seperti **Simpan profil** atau **Verifikasi berkas**. Tombol merah dengan teks putih memiliki kontras **6,46:1**.
- **Secondary.** Gunakan permukaan netral hangat dan teks cokelat gelap untuk tindakan pendamping, seperti **Filter**, **Kembali**, atau **Minta revisi**.
- **Accent.** Gunakan teal untuk informasi yang perlu cepat terlihat, seperti tenggat verifikasi atau konsekuensi bahwa profil hanya bisa disimpan sekali. Hue teal berjarak sekitar 179° dari merah pada roda HSL. Kontras teks teal terhadap tint-nya **5,51:1**.
- **Neutral.** Kanvas hangat mengisi latar, permukaan terang menampung konten, dan warna sekunder memberi pembeda pada toolbar atau header tabel.
- **Fokus keyboard.** Gunakan `focus-ring-rail` (putih, **6,46:1** terhadap merah) untuk semua elemen interaktif di rail navigasi. Pada permukaan terang, gunakan `focus-ring-light` (slate, **6,00:1** terhadap `surface`).

Gunakan **90% netral, 8% merah, dan 2% teal** sebagai perkiraan komposisi pada viewport desktop `1440px`. Sesuaikan luas tiap warna pada layar yang lebih sempit. Nilai kepatuhan berdasarkan peran tiap warna. Merah menandai rail navigasi dan aksi utama, teal muncul saat ada informasi prioritas, dan label status memakai warna semantiknya sendiri.

| Status | Token teks dan latar | Penggunaan |
|---|---|---|
| Menunggu | `waiting-text` / `waiting-surface` | Menunggu pemeriksaan pada cakupan yang ditampilkan. |
| Terverifikasi | `verified-text` / `verified-surface` | Tampilkan nama unit ketika hasil hanya berlaku untuk unit tersebut. |
| Perlu Revisi | `revision-text` / `revision-surface` | Sertakan bagian yang perlu diperbaiki dan alasannya pada detail. |
| Ditolak | `rejected-text` / `rejected-surface` | Cadangkan tint merah muda untuk label Ditolak. Tampilkan alasan penolakan pada detail. |

Gunakan label teks pada setiap status. Ikon dapat mempercepat pemindaian. Pertahankan target kontras **4,5:1** untuk teks normal dan **3:1** untuk informasi visual yang diperlukan guna mengenali kontrol atau state. Hairline ringan berfungsi sebagai pemisah layout. Batas input yang diperlukan untuk mengenali kontrol memakai `control-border`. [WCAG 2.2 untuk kontras teks](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [WCAG 2.2 untuk kontras nonteks](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

## Typography

Gunakan **Inter Variable** untuk judul, navigasi, label, form, tombol, dan data tabel. Tracking negatif tipis berlaku pada judul halaman. Gunakan tracking normal untuk isi agar mudah dibaca pada ukuran kecil. Tetapkan bahasa antarmuka ke bahasa Indonesia dan gunakan kapitalisasi kalimat untuk label.

Gunakan **Geist Mono** khusus untuk tampilan NIM dan ID pengajuan. Naikkan ukuran identifier ke `14/20px` pada form atau detail bila perlu. Simpan petunjuk dan alasan revisi dalam sans karena keduanya perlu dibaca sebagai kalimat.

## Layout

- **Ritme.** Gunakan skala spasi berbasis `4px`. Letakkan label dan kontrol berdekatan. Gunakan jarak yang lebih lebar untuk membedakan bagian form, toolbar, dan detail.
- **Auth dan onboarding.** Gunakan kolom form maksimal `440px` dengan judul tugas sebagai `h1`. Untuk Masuk dan Daftar mulai `1024px`, bagi kanvas `40/60` antara panel identitas dengan satu foto wisuda `4:5` dan panel form. Di bawah `1024px`, gunakan satu kolom dengan header ringkas. Onboarding tetap satu kolom dan menjelaskan konsekuensi penyimpanan tepat sebelum tombol simpan.
- **Portal desktop.** Pakai jalur navigasi merah selebar `64px` di sisi kiri. Header menampilkan identitas dan konteks peran atau unit sekali. Gunakan indikator pilihan pada item aktif yang terbaca terpisah dari warnanya.
- **Verifikator.** Tempatkan antrean di kiri dan detail berkas terpilih di kanan. Titik awal pembagian ruang adalah sekitar `60/40`, dengan garis tipis di antaranya. Tampilkan toolbar dan antrean sebagai satu area kerja. Nama, NIM, dan status menjadi kolom inti.
- **Admin dan Mahasiswa.** Pilih komposisi sesuai tugas utama. Portal Mahasiswa mengutamakan status pengajuan milik pengguna. Admin mengutamakan ringkasan pendaftar sesuai cakupan akses. Gunakan dua panel jika pengguna mendapat manfaat dari membandingkan daftar dengan detail.
- **Layar sempit.** Ganti rail dengan header atas ringkas berisi tombol berlabel **Menu** dan tautan navigasi berlabel teks. Saat daftar dan detail tidak dapat terbaca berdampingan, tampilkan antrean sebagai satu kolom dan buka detail pada tampilan tersendiri. Tampilkan nama atau NIM, status, dan akses ke detail. Gunakan target sentuh minimal `44 × 44px`.
- **Kembali ke antrean.** Saat Verifikator kembali dari detail, pulihkan filter dan posisi gulir. Kembalikan fokus keyboard ke kontrol pembuka detail pada baris asal. Jika baris sudah hilang dari hasil, arahkan fokus ke judul antrean.

## Elevation & Depth

Bedakan tingkat permukaan melalui kanvas, panel kerja, dan toolbar. Gunakan hairline `1px` untuk batas antarpanel. Form, tabel, dan detail berkas memakai permukaan rata. Menu mengambang dan dialog dapat memakai bayangan ringan ketika bidangnya perlu dipisahkan dari konten di belakang.

## Shapes

Gunakan radius `6px` untuk tombol dan kontrol, `4px` untuk label status, serta hingga `12px` untuk panel mandiri. Pertahankan garis dan sudut yang bersih saat panel menjadi bagian dari satu ruang kerja. Status dan menu aktif dibedakan dengan teks, ikon, atau posisi indikator yang konsisten.

## Components

Terapkan `min-height: 44px` pada seluruh kontrol interaktif dan baris tabel. Biarkan tingginya bertambah sesuai isi agar label, nama Mahasiswa, dan teks status dapat membungkus tanpa terpotong, termasuk pada zoom browser `200%`.

| Komponen | Perilaku visual |
|---|---|
| Tombol utama dan sekunder | Utamakan label berbentuk tindakan. Beri umpan balik saat submit dan cegah pengiriman ulang selama permintaan berjalan. |
| Field form | Tautkan label, hint, dan pesan error ke kontrol. Gunakan outline fokus `2px` dengan offset `2px` sesuai permukaannya. Setelah submit gagal, arahkan fokus ke ringkasan error atau field invalid pertama. |
| Navigasi portal | Gunakan ikon dengan nama yang dapat diakses. Pada desktop, tampilkan label saat ikon menerima fokus atau hover. Tandai menu aktif lewat garis pendek di dalam item dan `aria-current="page"`. Untuk fokus pada rail, gambar outline putih `2px` di sekeliling item dengan offset `2px` yang memperlihatkan latar merah. Sisakan ruang agar outline terlihat utuh pada item aktif maupun nonaktif. |
| Baris antrean | Tandai pilihan dengan latar `selection-surface` yang netral hangat dan garis vertikal `primary` di kiri. Sediakan kontrol pembuka detail yang bisa difokuskan. Gunakan `aria-selected` pada baris jika memakai pola grid yang mendukungnya. Pada tabel native, gunakan `aria-current="true"` pada kontrol pembuka detail untuk menandai pengajuan yang sedang ditampilkan. Gunakan outline fokus yang terpisah dari garis seleksi. |
| Detail berkas | Tampilkan ID, mahasiswa, status dalam cakupannya, dan daftar berkas. Kelompokkan tindakan di bawah isi. Tampilkan tindakan sesuai izin dan status pengajuan. |
| Status dan pesan prioritas | Status berada di dekat entitas yang dijelaskannya. Teal menyampaikan informasi prioritas dengan copy singkat. Permintaan revisi atau penolakan menangkap alasan sesuai kontrak fitur. |
| Loading, sukses, konflik, dan error | Sebutkan operasi yang berlangsung. Tampilkan hasil setelah operasi berhasil. Saat onboarding sudah disimpan dari tab lain, jelaskan bahwa perubahan dari tab ini tidak tersimpan dan tampilkan aksi **Lanjutkan ke Portal**. Berikan coba ulang jika operasi dapat diulangi. |

### Status pemuatan

- **Skeleton** untuk konten yang sedang dimuat, termasuk form, tabel, daftar, dan panel dashboard. Pertahankan data yang masih bisa digunakan ketika memuat ulang di latar belakang.
- **Status pada kontrol** untuk masuk, mendaftar, otorisasi dan penautan Google, verifikasi email, lupa dan reset kata sandi, simpan profil, dan keluar. Kontrol yang memulai permintaan menampilkan status sesuai tindakan.
- **Overlay SIYudisium** untuk pemeriksaan sesi yang menahan akses ke halaman masuk, daftar, verifikasi email, penautan akun, onboarding, dan portal. Overlay baru tampil setelah 220 ms. Gunakan kata kerja yang sesuai dengan pekerjaan yang sedang berlangsung. Untuk pekerjaan tanpa ukuran kemajuan, indikator bergerak tanpa persentase.

`BrandedLoadingBoundary` menerima `pending`, `title`, deskripsi opsional, `scope` (`fullscreen` atau `region`), dan `progress` opsional pada rentang 0–100. Untuk pemeriksaan sesi, ikat `pending` ke `status === "loading"`. Untuk beberapa operasi pada area yang sama, pertahankan `pending` selama masih ada operasi yang memblokir area itu.

Gunakan `public/assets/auth/LogoSIYudisium2.png` sebagai logo persegi melalui `next/image`. Ikon bergeser dari tengah untuk menampilkan tulisan SIYudisium, kemudian kembali ke tengah dalam satu siklus tanpa mengubah ukuran panel. Overlay memakai palet terang aplikasi dan palet gelap lokal sesuai preferensi sistem. Blur latar tetap 4 px. Dalam mode gerak rendah, ikon dan tulisan tampil statis serta indikator berhenti bergerak.

Saat overlay tampil, konten yang dicakup menjadi inert dan ditandai sibuk. Fullscreen mengunci gulir dan mengalihkan fokus. Fokus sebelumnya dipulihkan jika elemennya masih tersedia. Saat operasi berakhir, konten aktif kembali selama animasi keluar. Pemeriksaan sesi yang tidak mendapat respons dalam 15 detik menampilkan pemulihan **Coba lagi**.

### Kondisi antrean

| Kondisi | Pesan dan tindakan |
|---|---|
| Belum ada penugasan | Tampilkan **Belum ada penugasan** dan jelaskan cakupan dengan nama unit aktif, misalnya “Antrean ini menampilkan berkas yang ditugaskan ke Unit Akademik.” |
| Hasil filter kosong | Tampilkan **Tidak ada pengajuan yang cocok dengan filter ini** dan tombol **Reset filter**. |
| Gagal memuat data | Tampilkan **Ada gangguan saat memuat antrean verifikasi.** Sediakan tombol **Coba lagi** dan pertahankan filter saat memuat ulang. |

Jika baris terpilih hilang dari daftar setelah filter atau status verifikasi berubah, kosongkan isi dan tindakan di panel detail. Tampilkan placeholder netral **Pilih pengajuan untuk melihat detail**. Pada layar sempit, jika pengguna masih berada di tampilan detail, tampilkan placeholder yang sama dengan tautan **Kembali ke antrean**.

Gunakan sekitar `100ms` untuk respons hover atau tekan dan `150–200ms` untuk transisi biasa. Gunakan hingga `400ms` jika transisi membantu pengguna mengikuti perubahan konteks. Tampilkan fokus dan pesan validasi segera. Hormati `prefers-reduced-motion`.

## Do's and Don'ts

- Mulai setiap halaman dari tindakan atau informasi yang dibutuhkan pengguna. Tempatkan identitas institusi sekali pada header atau jalur navigasi.
- Pakai merah solid untuk tindakan utama dan navigasi portal. Tampilkan **Ditolak** sebagai label semantik dengan tint pucat, dan **Perlu Revisi** sebagai label amber.
- Cadangkan teal untuk informasi yang pantas mendapat perhatian ekstra. Tulis konsekuensi dan langkah lanjut dekat kontrol yang relevan.
- Gunakan garis, jarak, dan perbedaan permukaan untuk mengelompokkan isi. Hindari kartu bertumpuk, gradien dekoratif, strip promosi, dan badge pengulang judul.
- Gunakan status yang berasal dari data aplikasi. Tampilkan periode, tenggat, dan fitur hanya jika informasinya tersedia dan sesuai konteks layar. Jauhkan nilai internal seperti `nextPath` dari antarmuka pengguna.
- Uji fokus di rail, termasuk pada menu aktif. Uji antrean dengan nama Mahasiswa panjang di layar sempit dan pada zoom browser `200%`. Pastikan teks tidak terpotong dan filter, posisi gulir, serta fokus kembali ke baris asal setelah menutup detail.
- Uji tiga kondisi antrean dan pastikan panel detail kosong saat pilihan keluar dari hasil. Periksa keterbacaan status, alur simpan profil hingga portal, serta reduced motion pada komponen yang dirender.
