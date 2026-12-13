---
version: alpha
name: SIYudisium UISI
description: "Ruang kerja Extra Compact untuk yudisium dan wisuda, dengan permukaan netral dan aksen merah SIYudisium."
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
    fontSize: "1.25rem"
    lineHeight: "1.75rem"
    fontWeight: 600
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
  workspace-body:
    fontFamily: "Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "0.8125rem"
    lineHeight: "1.25rem"
    fontWeight: 400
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
    backgroundColor: "{colors.background}"
    textColor: "{colors.text}"
    width: "52px"
  table-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.workspace-body}"
    padding: "4px 12px"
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

Portal SIYudisium memakai kepadatan **Extra Compact** dengan tema terang dan gelap. Permukaan netral membantu pemindaian tabel. Merah SIYudisium menandai navigasi aktif dan aksi utama. Halaman autentikasi dan onboarding memakai skala form yang terpisah dari skala portal.

Prinsip ketelitian spasi, garis pemisah, dan penggunaan aksen diadaptasi dari [referensi Linear](public/assets/linear-reference/design-linear.md). Gunakan [aset identitas SIYudisium](public/assets/logo-siyudisium.svg) sebagai rujukan logo. Akses dan cakupan data mengikuti [matriks RBAC](docs/backend/rbac-matrix.md).

## Colors

- **Primary.** Gunakan merah untuk navigasi aktif dan aksi utama per konteks, seperti **Simpan penugasan**. Pada tema gelap, merah memakai tint yang lebih terang agar terbaca di atas permukaan gelap.
- **Secondary.** Gunakan permukaan netral hangat dan teks cokelat gelap untuk tindakan pendamping, seperti **Filter**, **Kembali**, atau **Minta revisi**.
- **Accent.** Gunakan teal untuk informasi yang perlu cepat terlihat, seperti tenggat verifikasi atau konsekuensi bahwa profil hanya bisa disimpan sekali. Hue teal berjarak sekitar 179° dari merah pada roda HSL. Kontras teks teal terhadap tint-nya **5,51:1**.
- **Neutral.** Kanvas hangat mengisi latar, permukaan terang menampung konten, dan warna sekunder memberi pembeda pada toolbar atau header tabel.
- **Fokus keyboard.** Gunakan outline dari token `control-focus`. Workspace menyesuaikan warnanya dengan permukaan dan tema aktif.

Gunakan prinsip **60/30/10** pada workspace. Pada tema terang, `#FFFEFB` menjadi permukaan konten dan kontrol. `#F5F5F5` dipakai untuk sidebar dan header tabel. Merah `#B81935` menandai tindakan utama dan navigasi aktif. Proporsi dinilai berdasarkan fungsi warna pada layar, tanpa menghitung piksel. Status memakai token semantik masing-masing.

Pada tema gelap, sidebar memakai `#0D0E10`, panel utama `#141518`, dan header tabel serta input `#1B1C20`. Menu, dialog, dan tooltip memakai `#202125` agar terbaca sebagai permukaan di atas panel. Hairline `#2A2C31` membagi area, sementara batas input memakai `#686B73`. Aksi utama memakai merah `#BD2441` dengan teks putih. Merah `#F18A9A` dipakai untuk teks aktif, indikator pilihan, dan fokus keyboard.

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
- **Portal desktop.** Sidebar terbuka sekitar `232px`, dapat disetel antara `224–240px`, dan menciut ke `52px`. Sidebar memakai wordmark saat terbuka dan ikon persegi saat diciutkan. Simpan kondisi dan lebar terakhir melalui preferensi browser.
- **Verifikator.** Tempatkan antrean di kiri dan detail berkas terpilih di kanan. Titik awal pembagian ruang adalah sekitar `60/40`, dengan garis tipis di antaranya. Tampilkan toolbar dan antrean sebagai satu area kerja. Nama, NIM, dan status menjadi kolom inti.
- **Admin dan Mahasiswa.** Pilih komposisi sesuai tugas utama. Portal Mahasiswa mengutamakan status pengajuan milik pengguna. Admin mengutamakan ringkasan pendaftar sesuai cakupan akses. Gunakan dua panel jika pengguna mendapat manfaat dari membandingkan daftar dengan detail.
- **Layar sempit.** Ganti rail dengan header atas ringkas berisi tombol berlabel **Menu** dan tautan navigasi berlabel teks. Saat daftar dan detail tidak dapat terbaca berdampingan, tampilkan antrean sebagai satu kolom dan buka detail pada tampilan tersendiri. Tampilkan nama atau NIM, status, dan akses ke detail. Gunakan target sentuh minimal `44 × 44px`.
- **Kembali ke antrean.** Saat Verifikator kembali dari detail, pulihkan filter dan posisi gulir. Kembalikan fokus keyboard ke kontrol pembuka detail pada baris asal. Jika baris sudah hilang dari hasil, arahkan fokus ke judul antrean.

## Skala Extra Compact untuk workspace

| Elemen | Ukuran dan tinggi garis | Bobot |
| --- | --- | --- |
| Judul halaman | 20/28 px | 600 |
| Judul bagian dan dialog | 16/24 px | 600 |
| Judul panel kecil | 14/20 px | 600 |
| Teks utama | 13/20 px | 400 |
| Navigasi, tombol, dan data utama tabel | 13/18 px | 500 |
| Input, combobox, dan pencarian | 13/18 px | 400 |
| Label, judul kolom, dan paginasi | 12/16 px | 500 |
| Breadcrumb dan tooltip | 12/16 px | 400 |
| Petunjuk dialog dan validasi | 12/18 px | 400 |
| Metadata dan badge | 11/16 px | 400–500 |

Token workspace didefinisikan di `src/app/globals.css` dan mengikuti tema sistem hingga pengguna memilih tema dari header. Gunakan spasi `8px` antar kontrol yang berkaitan, `20px` antarbagian, dan `16px` untuk panel ringkas. Pertahankan font input yang nyaman pada ponsel dan indikator fokus yang terlihat.

Pada Manajemen Pengguna, kolom **Nama pengguna** menampilkan avatar `36px`, nama `15/20px` semibold, dan email `13/18px` dalam dua tingkat. Kotak pencarian putih pada tema terang. Pencarian, filter Role, dan filter Unit menggunakan kontrol `40px` di desktop dan `44px` pada perangkat sentuh. Animasi pembuka berlaku pada panel dropdown. Teks opsi tampil tajam pada posisi akhirnya sejak panel mulai terbuka. Sidebar menampilkan logo horizontal selebar `140px` saat terbuka.

Pada Manajemen Pengguna dan Pemantauan Pengajuan, gunakan satu card per hasil saat viewport di bawah `768px` atau panel hasil lebih sempit dari `640px`. Metadata card memakai dua kolom, dengan nilai yang dapat membungkus. Kontrol urutan di Manajemen Pengguna tersedia di atas daftar card. Pencarian tampil selebar panel pada layar sempit, dengan pasangan Peran dan Unit atau Periode dan Program Studi di satu baris. Filter Status Pengajuan memakai satu baris penuh.

Indikator verifikasi unit memakai token terpisah dari badge. Menunggu memakai `#B88600` / `#FACC15`, Disetujui `#16A34A` / `#4ADE80`, dan Ditolak `#DC2626` / `#F87171` untuk tema terang dan gelap. Tooltip menampilkan keputusan tiap unit. Pada perangkat sentuh, indikator dapat membuka daftar keputusan melalui satu target sentuh.

Dialog detail pengajuan menempatkan judul dan tombol tutup di atas isi yang dapat digulir. Card unit mulai dari atas, dengan tinggi yang sama dalam satu baris desktop dan tinggi alami dalam satu kolom di mobile.

Tabel menampilkan identitas, verifikasi email, role, dan unit. Menu akun menampilkan **Lihat detail akun**, **Ubah penugasan**, **Nonaktifkan akses** atau **Aktifkan kembali**, dan **Hapus akun**. Konfirmasi tindakan akses melalui dialog, dengan fokus awal pada **Batal** dan alasan wajib saat menonaktifkan akses. Status akses ditampilkan terpisah dari verifikasi email. Detail memuat status profil, pelaku, waktu dalam WIB, dan riwayat perubahan akses.

### Komponen dan perilaku workspace

Pada Manajemen Pengguna, pencarian nama, email, atau NIM memakai Command Base UI. Ketikan langsung tampil. Pencarian otomatis berjalan 350 ms setelah pengguna berhenti mengetik, mulai dari tiga karakter. Tekan Enter untuk mengirim pencarian yang lebih pendek. Mengosongkan kolom langsung meminta atau memulihkan daftar tanpa pencarian.

Tabel memakai Skeleton saat pertama dimuat. Pencarian, filter, pengurutan, dan perpindahan halaman mempertahankan hasil sebelumnya sembari menampilkan spinner di samping judul. Tindakan yang sedang diproses menampilkan spinner di tombol yang menjalankannya. Nama dan email membungkus utuh. Animate UI Pagination muncul saat hasil yang cocok melebihi 20 akun.

Dialog Detail akun menampilkan snapshot dari baris yang dipilih saat dibuka. Skeleton hanya berada di bagian Riwayat perubahan akses. Pesan gagal dan tombol Coba lagi muncul di bagian yang sama, sehingga identitas akun tetap bisa dibaca saat koneksi terganggu.

| Komponen | Sumber dan penggunaan |
| --- | --- |
| Sidebar dan lebar panel | [Animate UI Sidebar](https://animate-ui.com/docs/primitives/base-ui/sidebar) dan [shadcn/ui Resizable](https://ui.shadcn.com/docs/components/base/resizable). Layout Admin menjaga sidebar dan lebarnya saat berpindah halaman. Dialog **Menu** pada layar sempit bergeser dari kiri dengan [Animate UI Slide](https://animate-ui.com/docs/primitives/animate-ui/slide). Lebarnya `260–280px` mengikuti viewport, dengan tinggi item navigasi `44px`. |
| Transisi halaman Admin | Fade [Animate UI Page Transition](https://animate-ui.com/docs/primitives/animate-ui/page-transition) diadaptasi sebagai animasi elemen konten setelah pathname baru dirender. Sidebar dan header berada di luar animasi. Fade berhenti saat tab disembunyikan atau reduced motion diaktifkan. Browser tanpa View Transition API berpindah langsung. Pemuatan ulang data, pencarian, filter, pengurutan, dan pagination memakai indikator lokal. |
| Pilihan, dialog, dan aksi | [Animate UI Combobox](https://animate-ui.com/docs/primitives/base-ui/combobox), [Dialog](https://animate-ui.com/docs/primitives/base-ui/dialog), dan [Ripple Button](https://animate-ui.com/docs/primitives/animate-ui/ripple-button). Pertahankan aksi berbasis tombol dan cegah penutupan dialog saat menyimpan. |
| Teks terpotong | [Animate UI Tooltip](https://animate-ui.com/docs/primitives/base-ui/tooltip) pada kontrol berikon dan teks yang benar-benar terpotong. Ukur ulang saat ukuran kolom, konten, atau font berubah. Tampilkan nama dan alamat email utuh dengan pembungkusan kata. |
| Tabel dan pencarian | [shadcn/ui Data Table](https://ui.shadcn.com/docs/components/base/data-table) dengan TanStack Table. Gunakan [Command](https://ui.shadcn.com/docs/components/base/command) untuk pencarian inline dan [Input](https://ui.shadcn.com/docs/components/base/input) pada form teks. Server menerapkan pencarian, filter, dan urutan sebelum paginasi. Lebar kolom bisa diubah dengan drag atau panah keyboard. |
| Paginasi | [Animate UI Pagination](https://animate-ui.com/docs/primitives/base-ui/pagination). Tampilkan kontrol mulai 21 hasil pada ukuran halaman 20. Reset halaman ketika filter, pencarian, atau urutan berubah. |
| Identitas dan status | [Breadcrumb](https://ui.shadcn.com/docs/components/base/breadcrumb), [Badge](https://ui.shadcn.com/docs/components/base/badge), dan avatar tunggal Base UI. Gunakan [Animate UI Avatar Group](https://animate-ui.com/docs/primitives/animate-ui/avatar-group) apabila sebuah data mewakili beberapa orang. |
| Memuat data | [Skeleton](https://ui.shadcn.com/docs/components/base/skeleton) untuk data biasa. Pertahankan isi saat pemuatan ulang. Gunakan status lokal saat menyimpan dan simpan overlay berlogo untuk operasi autentikasi yang menahan navigasi. |

Pakai label Indonesia yang menyebut tindakan atau hasil, seperti **Cari nama atau email**, **Simpan penugasan**, dan **Tidak ada akun yang cocok**. Gunakan durasi singkat dan hormati preferensi pengurangan gerak.


## Elevation & Depth

Bedakan tingkat permukaan melalui kanvas, panel kerja, dan toolbar. Gunakan hairline `1px` untuk batas antarpanel. Form, tabel, dan detail berkas memakai permukaan rata. Menu mengambang dan dialog dapat memakai bayangan ringan ketika bidangnya perlu dipisahkan dari konten di belakang.

## Shapes

Gunakan radius `6px` untuk tombol dan kontrol, `4px` untuk label status, serta hingga `12px` untuk panel mandiri. Pertahankan garis dan sudut yang bersih saat panel menjadi bagian dari satu ruang kerja. Status dan menu aktif dibedakan dengan teks, ikon, atau posisi indikator yang konsisten.

## Components

Target desktop workspace adalah kontrol standar `32px`, kontrol kecil `28px`, header tabel `32px`, dan baris tabel `36px` atau lebih bila isi membungkus. Target kontrol sentuh `44px`. Form autentikasi dan onboarding mempertahankan kontrol minimum `44px`. Konten dapat membungkus pada zoom `200%`.

| Komponen | Perilaku visual |
|---|---|
| Tombol utama dan sekunder | Utamakan label berbentuk tindakan. Beri umpan balik saat submit dan cegah pengiriman ulang selama permintaan berjalan. |
| Field form | Tautkan label, hint, dan pesan error ke kontrol. Gunakan outline fokus `2px` dengan offset `2px` sesuai permukaannya. Setelah submit gagal, arahkan fokus ke ringkasan error atau field invalid pertama. |
| Navigasi portal | Gunakan ikon dengan nama yang dapat diakses dan tautan sesuai role. Saat sidebar diciutkan, tampilkan label melalui tooltip saat fokus atau hover. Tandai menu aktif melalui tint, warna teks, dan `aria-current="page"`. |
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
- Pakai merah untuk tindakan utama dan aksen navigasi aktif. Tampilkan **Ditolak** dan **Perlu Revisi** memakai token semantik masing-masing.
- Cadangkan teal untuk informasi yang pantas mendapat perhatian ekstra. Tulis konsekuensi dan langkah lanjut dekat kontrol yang relevan.
- Gunakan garis, jarak, dan perbedaan permukaan untuk mengelompokkan isi. Hindari kartu bertumpuk, gradien dekoratif, strip promosi, dan badge pengulang judul.
- Gunakan status yang berasal dari data aplikasi. Tampilkan periode, tenggat, dan fitur hanya jika informasinya tersedia dan sesuai konteks layar. Jauhkan nilai internal seperti `nextPath` dari antarmuka pengguna.
- Uji fokus di rail, termasuk pada menu aktif. Uji antrean dengan nama Mahasiswa panjang di layar sempit dan pada zoom browser `200%`. Pastikan teks tidak terpotong dan filter, posisi gulir, serta fokus kembali ke baris asal setelah menutup detail.
- Uji tiga kondisi antrean dan pastikan panel detail kosong saat pilihan keluar dari hasil. Periksa keterbacaan status, alur simpan profil hingga portal, serta reduced motion pada komponen yang dirender.
