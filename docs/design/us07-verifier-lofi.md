# US-07 · Portal Verifikator

Wireframe monokrom untuk persetujuan sebelum Prompt 2B. Rute halaman `/dashboard/verifikator/[unit]`. Kontrak backend `54265ff`. Nama, angka, dan tanggal pada diagram adalah contoh.

## 1. Antrean unit · Desktop (≥ md)

```text
+----------------+--------------------------------------------------------------------------------------------+
| SIYudisium [<] | Verifikator > Kaprodi                                                           [Profil] |
|                +--------------------------------------------------------------------------------------------+
| > Kaprodi      | Antrean unit     [Prodi: IF]                                                              |
|                |                                                                                            |
|                | [Total 24]     [Menunggu 8]     [Disetujui 13]     [Ditolak 3]                               |
|                |  --------                                                                                  |
|                | Cari Nama/NIM                                                                              |
|                | [ Nama atau NIM                       ]   [Periode aktif]                  [Reset filter]* |
|                |                                                                                            |
|                | Mahasiswa / NIM  Periode  Progres berkas  Status                 Lama menunggu  Aksi       |
|                | ------------------------------------------------------------------------------------------ |
|                | Nara Wijaya      Gasal    1/2  [==--]     Belum diverifikasi    2 hari         [Periksa    ] |
|                | 3012310090                                (o) Menunggu                                    |
|                | Dita Laras       Gasal    2/2  [====]     Sudah diverifikasi    —              [Lihat detail]|
|                | 3012310091                                (+) Disetujui                                   |
|                |                                                                                            |
|                | Baris per halaman [20 v]     1–20 dari 24         [Sebelumnya]  1 / 2  [Berikutnya]         |
+----------------+--------------------------------------------------------------------------------------------+
```

- Gunakan shell yang ada untuk logo, sidebar, breadcrumb, dan profil. Tampilkan **Prodi: IF** hanya bila `scope.studyProgramCode` tersedia. Biarkan nama dan periode membungkus saat sidebar mengurangi lebar konten.
- KPI menjadi satu strip **Tabs** sebagai filter status. **Total** ↔ `all`, **Menunggu** ↔ `menunggu`, **Disetujui** ↔ `disetujui`, **Ditolak** ↔ `ditolak`. Perubahan menyinkronkan URL dan mengembalikan `page=1`. Indikator meluncur saat pilihan berubah. Angka memakai `data.summary` dan hanya beranimasi jika nilainya berubah. Desktop memakai strip ini sebagai satu-satunya pemilih status.
- **Periode aktif** adalah badge statis dengan `periodId` dihilangkan. Jika URL membawa ID eksplisit, ganti dengan **Periode dipilih** dan tombol **Kembali ke periode aktif**. Tombol menghapus `periodId` dan membuka halaman pertama sambil mempertahankan pencarian, status, dan ukuran halaman. Nama periode tidak ditebak dari hasil kosong.
- Tabel memakai `data.items` langsung dari `GET /api/verifiers/applications`. Pertahankan urutan server: Menunggu dulu, lalu `submittedAt ASC` dan `applicationId ASC`. Ambil detail setelah pengguna membuka pengajuan.
- Badge memadukan ikon, warna, dan teks: jam + amber **Belum diverifikasi · Menunggu**, centang + hijau **Sudah diverifikasi · Disetujui**, silang + merah **Sudah diverifikasi · Ditolak**. Teks boleh menjadi dua baris. **Lama menunggu** memakai **Hari ini** untuk 0, **X hari** untuk nilai positif, dan **—** untuk `null`. Gunakan tombol selebar sama: **Periksa** jika `verified: false`, **Lihat detail** jika `verified: true`. Nama aksesibel tombol menyertakan nama mahasiswa.
- Progres menampilkan `x/y` dan bar tipis yang dapat difokuskan. Tooltip berbunyi **x dari y berkas terunggah · z%** saat hover atau fokus. Jika `requiredFilesCount === 0`, tampilkan teks polos **Tanpa persyaratan** tanpa bar.
- Cari setelah jeda 350 ms, langsung dengan Enter, atau langsung saat input dikosongkan. Pilihan **Baris per halaman** menawarkan 10, 20, dan 50, default 20. Ganti ukuran atau filter untuk kembali ke `page=1`. **Reset filter** (*) hanya muncul bila pencarian, status, periode, atau ukuran halaman berbeda dari default. Reset mengembalikan semuanya ke default. Berpindah halaman saja tidak memunculkan reset.
- Pagination mengikuti respons server. Sembunyikan rentang dan tombol halaman ketika `totalItems === 0`. Jika keputusan mengosongkan halaman di luar rentang tetapi masih ada hasil, pindah sekali ke halaman terakhir yang valid. **Baris per halaman** tetap dapat ditemukan saat kosong.

## 2. Antrean unit · Mobile (390 px)

```text
+----------------------------------------+
| [Menu] Kaprodi                [Profil] |
+----------------------------------------+
| Antrean unit [Prodi: IF]               |
| Total 24           Menunggu 8          |
| Disetujui 13       Ditolak 3            |
| [ Cari Nama/NIM          ] [Filter (0)] |
|                                        |
| Nara Wijaya                    (o)     |
| 3012310090   Belum diverifikasi        |
|              Menunggu                  |
| Gasal 2026/2027                        |
| Berkas 1/2      Lama menunggu: 2 hari   |
| [ Periksa                            ] |
| -------------------------------------- |
| Dita Laras                     (+)     |
| 3012310091   Sudah diverifikasi        |
|              Disetujui                 |
| Gasal 2026/2027                        |
| Berkas 2/2      Lama menunggu: —        |
| [ Lihat detail                       ] |
+----------------------------------------+

Filter (Sheet dari bawah)
+----------------------------------------+
| Filter antrean                    [X] |
| [Periode aktif]                        |
| Status        [Menunggu             v] |
| Baris/halaman [20                   v] |
| [Reset filter]*              [Terapkan]|
+----------------------------------------+
```

- Sejajarkan pencarian fleksibel dan tombol **Filter (n)** berukuran tetap dalam satu baris. Ringkasan dua baris di layar ini hanya informatif. Sisakan ruang agar kartu pertama terlihat tanpa membuka Sheet.
- Sheet memuat badge periode, status, ukuran halaman, dan reset bila relevan. Untuk ID eksplisit gunakan **Periode dipilih** dan **Kembali ke periode aktif**. `n` menghitung status, periode, dan ukuran halaman yang berbeda dari default. Pencarian sudah terlihat di luar Sheet. Terapkan pilihan sebagai satu perubahan URL di **Terapkan**. Menutup tanpa menerapkan mengembalikan fokus ke tombol **Filter** dan mempertahankan filter yang sedang berlaku.
- Semua kartu memakai urutan yang sama: blok nama/NIM/status, periode, baris berkas dan lama menunggu, lalu tombol. Gunakan area metadata 2 kolom agar posisi **Berkas** konsisten saat status berubah. Judul panjang membungkus. Tombol aksi minimal `min-h-[44px]` dan halaman tidak scroll horizontal.

## 3. Detail pengajuan · `?applicationId=…`

```text
Verifikator > Perpustakaan > Nara Wijaya                              [Profil]
[< Kembali ke antrean]

+-- Header melekat ----------------------------------------------------------+
| Nara Wijaya                           Status unit: Menunggu · 2 hari      |
| 3012310090 · IF                                  1/2 berkas                |
|                                                      [Tolak] [Setujui]    |
+---------------------------------------------------------------------------+
Diajukan 20 Des 2026, 09.15 WIB

Checklist persyaratan unit
----------------------------------------------------------------------------
Surat bebas pinjam        Terunggah · (mata) Dilihat
surat-bebas-pustaka.pdf · PDF · 420 KB                  [Pratinjau] [Unduh]
----------------------------------------------------------------------------
Bukti penyerahan skripsi                                     Belum diunggah

Riwayat Keputusan Unit
----------------------------------------------------------------------------
22 Des, 10.40 WIB · Diajukan ulang · Nara Wijaya
21 Des, 15.10 WIB · Ditolak · Rini
  Surat bebas pinjam belum terbaca.
... lima entri terbaru ...
[Lihat 3 riwayat lainnya]

Setelah simpan, bila kandidat tersedia
Pengajuan disetujui.                                   [Periksa berikutnya]

Varian header
Disetujui · Rini                                       [Ubah ke Ditolak]
Ditolak · Rini                                         [Ubah ke Disetujui]
[Selesai · 6/6 unit]   22 Des 2026, 11.03 WIB
```

- Header detail melekat di bawah topbar saat checklist dan riwayat digulir. Pada 390 px, identitas, status, dan progres tetap melekat di atas, sementara aksi berada di bar melekat bawah. Sisakan ruang konten sebesar tinggi bar agar item terakhir dan fokus keyboard tidak tertutup. Sediakan jalur kembali tanpa menggulir jauh.
- Breadcrumb memakai nama dari detail yang berhasil dimuat. Tambahkan hanya `applicationId` saat membuka atau mengganti detail. **Kembali ke antrean** menghapusnya sambil mempertahankan `q`, `status`, `periodId`, `page` dan `pageSize`. Pulihkan posisi dan fokus ke tombol baris asal atau ke judul antrean jika barisnya hilang.
- Tampilkan **Setujui** sebagai aksi utama dan **Tolak** sebagai outline saat masih menunggu. Setelah diputus, tampilkan hanya koreksi yang diizinkan `capabilities`: **Ubah ke Ditolak** memakai destructive outline, **Ubah ke Disetujui** memakai outline. Saat `lockReason: "completed"`, ganti aksi dengan badge persisten **Selesai · 6/6 unit** dan waktu `completedAt` dalam WIB, termasuk setelah refresh.
- Hitung progres detail dari `checklist.length` dan jumlah item dengan `document !== null` agar berlaku juga pada URL langsung. Reuse `verifier-unit-checklist.tsx` dan `verifier-document-preview.tsx`, URL pratinjau serta unduh dari `document`, shimmer, retry, dan focus return. Tandai **Dilihat** dengan ikon mata setelah modal dibuka. Status ini lokal untuk sesi layar, dikunci oleh `applicationId` dan ID dokumen, serta tidak memblokir keputusan.
- **Periksa berikutnya** menjadi aksi pada banner sukses persisten di detail. Cari kandidat melalui API list yang sama dengan `status=menunggu`, `page=1`, serta `q` dan `periodId` yang sedang dipakai. Ambil kandidat pertama menurut FIFO server dan abaikan ID yang baru diputus. Tampilkan aksi hanya jika kandidat tersedia. Pilihan ini mengganti hanya `applicationId`, memuat detail terbaru, lalu memfokuskan judul. URL antrean tetap menyimpan filter asal. Jika pencarian kandidat gagal, simpan umpan balik sukses dan sediakan **Coba lagi** untuk pencarian berikutnya.
- Timeline memakai urutan `createdAt DESC` dari server dan menunjukkan lima entri teratas. Jika lebih dari lima, **Lihat X riwayat lainnya** membuka sisanya melalui **Collapsible**, tanpa permintaan data kedua. Tampilkan `actorName`, waktu WIB, dan `reason` bila ada. Label event: **Disetujui**, **Ditolak**, **Diajukan ulang**. Jika kosong, tampilkan **Belum ada riwayat keputusan.**

## 4. Dialog konfirmasi

```text
+----------------------------------------------------------+
| Setujui pengajuan Nara Wijaya?                       [X] |
| Keputusan untuk Perpustakaan.                             |
| [! Baru 1 dari 2 berkas terunggah.]                       |
| Catatan (opsional)                                       |
| [                                                      ] |
|                                                    0/500 |
|                                    [Batal]     [Setujui] |
+----------------------------------------------------------+

+----------------------------------------------------------+
| Ubah keputusan Nara Wijaya ke Ditolak?              [X] |
| Saat ini: Disetujui oleh Rini                            |
| Alasan penolakan (wajib)                                 |
| [Scan tidak terbaca] [Dokumen belum ditandatangani]      |
| [Salah unggah berkas] [Belum lengkap]                    |
| [                                                      ] |
| Alasan penolakan wajib diisi.                      0/500 |
|                              [Batal] [Ubah ke Ditolak]  |
+----------------------------------------------------------+
```

- Dialog keputusan awal memakai **Setujui** atau **Tolak**. Dialog koreksi memakai **Ubah ke Disetujui** atau **Ubah ke Ditolak** dan banner status saat ini dari `application.unitStatus`. Tambahkan nama pengambil keputusan jika `decidedByName` tersedia. Chip **Tolak** mengisi kolom kosong atau menambahkan teks ke draft yang sudah ada. Teks selalu dapat diedit.
- Penghitung memakai `rawLength/500` dan menandai nilai di atas 500 dengan warna peringatan serta teks aksesibel. Paste dipertahankan utuh. Sebelum POST, trim kedua varian `reason`. Hasil trim untuk penolakan wajib sepanjang 1–500 karakter. Persetujuan boleh kosong, dinormalisasi ke `null` atau dihilangkan. Jika raw melebihi 500 karena spasi di tepi tetapi hasil trim tetap valid, jelaskan bahwa spasi tepi tidak ikut dikirim. Hubungkan pesan validasi dengan textarea.
- Untuk persetujuan dengan berkas kurang, tampilkan **Alert** amber dan fokuskan **Batal**. Jika lengkap, termasuk 0/0, fokus boleh langsung ke **Setujui**. Fokus awal dialog **Tolak** ke textarea. Dialog menjebak fokus hingga ditutup dan mengembalikannya ke pemicu. Jika pemicu tidak berlaku setelah menyimpan, fokuskan status terbaru atau judul detail.
- Saat `isSubmitting`, tampilkan spinner dan **Menyimpan…**. Blokir klik **X**, **Batal**, Escape, dan backdrop; cegah konfirmasi kedua. Untuk varian Radix, cegah dismiss di `onEscapeKeyDown` dan `onInteractOutside`. Wrapper repo berbasis Base UI, jadi gunakan guard penutupan pada dialog terkontrol untuk kedua sumber dismiss itu. Ketika request berakhir, kontrol tutup aktif kembali.
- `422` menampilkan pesan sebaris di bawah textarea dari `error.fieldErrors.reason` dan mempertahankan draft. `409` mempertahankan draft, menonaktifkan konfirmasi saat refetch, lalu mengevaluasi ulang `capabilities`. Jangan ulangi POST otomatis. Jika tindakan masih tersedia, minta konfirmasi ulang dengan status terbaru.
- Setelah `200`, muat ulang detail dan antrean. Umumkan hasil dengan toast yang sopan, pertahankan badge final jika `overallCompleted`, dan tawarkan **Periksa berikutnya** bila tersedia. Jika GET gagal setelah POST sukses, **Coba lagi** hanya mengulang GET.

## 5. Matriks state

| State | Tampilan dan tindakan |
|---|---|
| Loading awal | Skeleton sesuai bentuk KPI, baris, atau checklist. Shimmer horizontal reuse dari preview. Reduced motion memakai placeholder statis. Umumkan **Memuat antrean…** atau **Memuat pengajuan…**. |
| Filter, pagination, atau refresh | Pertahankan hasil sebelumnya sambil menandai daftar sedang diperbarui. Respons lama yang sudah dibatalkan tidak boleh menimpa hasil terbaru. |
| `summary.total === 0` | **Belum ada pengajuan untuk periode ini.** Respons nol tanpa `periodId` tidak membedakan periode terbuka yang kosong dan tidak adanya periode terbuka. |
| `summary.total > 0`, `totalItems === 0` | **Tidak ada pengajuan yang cocok.** Tawarkan **Reset filter** jika filter berbeda dari default. Jangan tampilkan rentang 1–0. |
| Jaringan atau 5xx | **Gagal memuat antrean.** atau **Gagal memuat pengajuan.** Sediakan **Coba lagi**. Bila hasil POST tidak diketahui, cek status terbaru sebelum menawarkan simpan lagi. |
| Keputusan identik | Aksi yang sama tidak ditawarkan. Koreksi sebaliknya mengikuti `capabilities` bila `lockReason: null`. |
| Final | **Selesai · 6/6 unit** dan waktu final terlihat di header melekat. Aksi keputusan disembunyikan. |
| `409 CONFLICT` | **Pengajuan sudah berubah. Periksa status terbaru.** Pertahankan draft dan muat ulang detail. Jika final atau keputusan yang sama sudah tercatat, konfirmasi tetap nonaktif dan dialog dapat ditutup. |
| `401` | **Sesi berakhir. Masuk kembali.** Pulihkan URL tujuan melalui alur masuk portal. |
| `403` | **Anda tidak memiliki akses ke pengajuan ini.** Bersihkan nama, berkas, dan riwayat lama. Sediakan kembali ke antrean pada detail. Untuk kegagalan pada daftar, gunakan **Anda tidak memiliki akses ke antrean ini.** |
| `404` | **Pengajuan tidak ditemukan.** Sediakan kembali ke antrean. Untuk `YUDISIUM_PERIOD_NOT_FOUND`, tampilkan **Periode tidak ditemukan.** dan **Kembali ke periode aktif**. |

**Tipografi dan tema.** Geist Sans dengan `tabular-nums` untuk KPI, progres `x/y`, dan durasi tunggu. Batasi Geist Mono ke NIM dan kode Prodi pendek. Gunakan token permukaan, teks, status, dan fokus dari tema terang dan gelap. Warna selalu disertai label atau ikon yang relevan.

## 6. Peta kontrak aktual · `54265ff`

| Operasi | Field yang dipakai |
|---|---|
| `GET /api/verifiers/applications` | Query `q` opsional maks. 100 sebelum trim, `status: all \| menunggu \| disetujui \| ditolak` default `all`, `periodId` opsional, `page` 1–10.000 default 1, `pageSize` 1–100 default 20. |
| Respons antrean | `scope.{unit,studyProgramCode?}`, `summary.{total,menunggu,disetujui,ditolak}`, `items[].{applicationId,student,period,submittedAt,uploadedFilesCount,requiredFilesCount,status,verified,actionStatus,waitingDays}`, `pagination.{page,pageSize,totalItems,totalPages}`. `period.{id,name}`. |
| `GET /api/verifiers/applications/detail` | Query hanya `applicationId`. Respons `application.{applicationId,submittedAt,completedAt,unitStatus,waitingDays,decidedAt,decidedByName,note}`, `student`, `checklist[].{name,instructions,document}`, `decisionHistory[].{id,eventType,decisionStatus,reason,actorName,createdAt}`, `capabilities.{canApprove,canReject,lockReason}`. |
| `POST /api/verifiers/applications/decision` | JSON `{applicationId,decision,reason?}`. `decision: disetujui \| ditolak`. `reason` boleh `null`, di-trim, maks. 500 karakter setelah trim, dan wajib ada isinya saat `ditolak`. Tidak mengirim unit atau Prodi dari UI. Origin harus sesuai origin aplikasi. |
| Respons keputusan | `{applicationId,unit,decision,reason,decidedAt,eventId,unitProgress:{approvedUnitsCount,totalUnits},completedAt,overallCompleted}`. `totalUnits` selalu 6. `unitProgress` adalah progres persetujuan antarunit, berbeda dari progres unggahan berkas. |

- `student.{name,nim,studyProgramCode}`. NIM dan Prodi boleh `null`. `document` boleh `null`, atau memuat `{id,fileName,mimeType,sizeBytes,previewUrl,downloadUrl}`. Tipe berkas yang dikirim adalah PDF, JPEG, dan PNG.
- `status`, `unitStatus`, dan `decisionStatus` memakai `menunggu | disetujui | ditolak`. `actionStatus` memakai `belum_diverifikasi | sudah_diverifikasi`. `waitingDays` dihitung menurut hari kalender WIB ketika menunggu dan bernilai `null` setelah diputus. `lockReason` hanya `"completed" | null`. Keputusan identik tidak menghasilkan nilai lock reason baru.
- ID permintaan harus berisi 1–128 karakter setelah trim. Query dan body bersifat ketat. Sukses dibungkus `{data}`, error dibungkus `{error:{code,message,fieldErrors?}}`. Ketiga endpoint menggunakan `Cache-Control: no-store`.

## 7. Pemetaan komponen untuk Prompt 2B

Audit `package.json`, `components.json`, `src/components/ui/`, `src/components/animate-ui/`, dan `DESIGN.md`. Registry shadcn memakai `base-nova` dengan Base UI. Paket `@animate-ui/react` 2.4.6, `@base-ui/react`, `radix-ui`, `motion`, dan `lucide-react` tersedia. Primitif paket dan wrapper lokal dicatat terpisah.

| Area | Sudah terpasang | Perlu ditambah di Prompt 2B |
|---|---|---|
| KPI dan filter cepat | `Separator` lokal. Animate UI `Tabs`, indikator, dan `SlidingNumber` tersedia di paket. | Hubungkan primitif ke strip KPI dan URL. `Card` shadcn belum ada sebagai komponen lokal. Satu strip berbatas cukup untuk layar ini, sehingga wrapper `Card` opsional bila pembungkus bersama memang dibutuhkan. |
| Toolbar desktop | `Input`, `Badge`, `Button` lokal. `WorkspaceTooltip` sudah membungkus Animate UI Tooltip. | Komposisi toolbar dan badge periode/Prodi. Gunakan tooltip hanya ketika membantu pemahaman kontrol. |
| Toolbar 390 px | `Button` dan `Badge` lokal. Dialog Base UI dan Animate UI Slide sudah dipakai di shell. | Belum ada `Sheet` lokal. Tambahkan komposisi bottom Sheet dengan dialog dan slide yang ada atau wrapper Sheet jika diperlukan. |
| Tabel dan progres | `Table` dan `Badge` lokal. Animate UI `Progress` dipakai di checklist, `Tooltip` di workspace, dan `Select` di kalender/onboarding. Primitif Animate UI Pagination dan pola `RequirementPager` tersedia. | Susun bar progres dan tooltip, kontrol ukuran halaman, serta pager berbasis `totalPages`. Belum ada `Pagination` atau `Select` shadcn sebagai wrapper lokal generik. |
| Loading | `Skeleton`, keyframe `shimmer` global, dan pola `motion-safe` pada preview. | Terapkan pada KPI, daftar, dan detail sesuai bentuk konten. |
| Detail dan timeline | `Breadcrumb`, shell, checklist, dan pratinjau dokumen lokal. Animate UI `Collapsible` tersedia di paket. | Header dan bar aksi melekat, kontrol Collapsible untuk riwayat tambahan, dan penanda sesi **Dilihat**. |
| Konfirmasi keputusan | `Dialog` lokal membungkus Animate UI. `AlertDialog` tersedia sebagai primitif paket, tanpa wrapper lokal. `Alert`, `Textarea`, `Button`, `Label`, dan `Spinner` lokal sudah ada. | Komposisi dialog, chip sebagai tombol biasa, guard dismiss, dan validasi alasan. Pakai `Spinner` lokal untuk peran `Loader2` agar indikator konsisten. |
| Feedback | `Toast` lokal memiliki `aria-live="polite"` dan `Badge` tersedia. Sonner tidak tercantum di dependensi. | Sambungkan toast, banner aksi lanjutan, dan badge final. Gunakan Toast lokal. |

**Motion budget.** Gunakan 150–250 ms dengan `ease-out` untuk perubahan orientasi yang jelas: indikator tab, buka/tutup Sheet, pengisian progres, serta perubahan angka bila nilainya benar-benar berubah. Pada reduced motion, pindahkan indikator dan tampilkan angka/isi secara langsung, tanpa shimmer. Tidak ada bounce, glow, atau fade-in lambat per baris.

## 8. Backlog API

- **[Backlog API]** Katalog periode Verifikator untuk pemilihan historis yang dapat dijelajah. Usulan endpoint baca-saja `GET /api/verifiers/periods` bila disetujui. Label periode pada versi ini tetap statis.
- **[Backlog API]** Ringkasan alasan terakhir pada baris **Ditolak**. `items[]` belum memiliki field tersebut. Alasan tersedia di detail melalui `application.note` atau event terkait, sehingga tabel tidak mengambil detail per baris.
- **[Backlog API]** Nama atau metadata periode pada respons detail untuk akses URL langsung. Ini non-blocking karena identitas, status, checklist, dan riwayat sudah berasal dari detail. Nama periode yang tidak tersedia cukup dihilangkan.

**Gate review.** Dokumen ini menunggu persetujuan final sebelum perubahan kode atau penambahan komponen di Prompt 2B.
