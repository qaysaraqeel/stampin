<div align="center">

<img src="docs/stampin/logo-hitam.svg" alt="Logo Stampin" width="112">

# Stampin

**Kartu loyalitas digital untuk bisnis F&B.**<br>
Kunjungan sederhana, hubungan yang bermakna.

**[Buka demo](https://stampin-swart.vercel.app)** · [Fitur](#fitur-utama) · [Pratinjau](#pratinjau) · [Teknologi](#teknologi) · [Memulai](#memulai) · [Contoh penggunaan](#contoh-penggunaan) · [Akun demo](#akun-demo)

![React](https://img.shields.io/badge/React_19-20232a?logo=react&logoColor=61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite_8-646cff?logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-1c1c1c?logo=supabase&logoColor=3ecf8e)
![Vercel](https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white)
![Telegram](https://img.shields.io/badge/Telegram_Bot-26a5e4?logo=telegram&logoColor=white)

</div>

<a href="https://stampin-swart.vercel.app"><img src="docs/stampin/beranda.jpg" alt="Landing page Stampin dengan kartu loyalitas 3D berwarna ungu"></a>

Kartu stamp kertas mudah hilang, dan pemilik usaha tidak tahu siapa pelanggan yang kembali. Stampin memindahkan kartu itu ke ponsel pelanggan tanpa perlu mengunduh aplikasi. Pemilik usaha mendapat data kunjungan, reward, dan pelanggan yang mulai jarang datang.

Proyek ini masih berupa demo MVP.

## Fitur utama

| Pengguna | Yang bisa dilakukan |
| --- | --- |
| **Pelanggan** | Membuka kartu dari link pribadi, melihat progres stamp, level, dan reward, menampilkan QR ke kasir, membaca notifikasi di lonceng, memilih satu dari sembilan wajah sebagai avatar, serta membagikan cerita kunjungannya. |
| **Pemilik dan kasir** | Memindai kartu dengan kamera, memberi stamp, menukar reward, mengelola member, dan mengatur desain kartu. |
| **Pemilik** | Membaca analitik kunjungan, meminta Sapain menyiapkan pesan untuk pelanggan yang lama tidak datang, membuat campaign, serta menerima laporan harian di Telegram. |
| **Super Admin** | Memantau semua bisnis, melihat pembayaran, menangguhkan bisnis, serta membuka atau menutup pendaftaran. |

Kartu di ponsel pelanggan ikut berubah beberapa detik setelah kasir memberi stamp. Saat kartu penuh, pelanggan mendapat reward dan naik level.

### Cerita kunjungan

Pelanggan bisa membuka empat slide layar penuh berisi jumlah kunjungan, hari andalan, julukan, dan kartunya. Tiap slide bisa disimpan atau dibagikan sebagai gambar, dalam mode terang atau gelap. Gambar itu tidak memuat nama, nomor HP, Card ID, atau link pribadi.

### Sapain, agen AI

Sapain membantu mengajak kembali pelanggan yang lama tidak datang.

1. **Membaca data.** Dari satu permintaan, Sapain memilih sendiri data yang diperlukan. Yang dibaca hanya angka ringkasan, tanpa nama dan nomor pelanggan.
2. **Menyusun usulan.** Isinya target pelanggan, pesan, dan alasannya.
3. **Menunggu keputusan.** Pemilik bisa mengubah pesan, menyetujui, atau menolak. Tanpa persetujuan, tidak ada pesan yang sampai ke pelanggan.
4. **Menampilkan pesan.** Pesan yang disetujui muncul di lonceng kartu pelanggan, gratis, dan bisa ditarik kapan saja.
5. **Menghitung hasil.** Dashboard menampilkan berapa penerima yang berkunjung setelah pesan tampil.

Batas ini dijaga aturan database, bukan hanya instruksi ke AI. Sapain tidak punya akses untuk memberi stamp, menukar reward, atau menyetujui usulannya sendiri.

### Bot Telegram dan AI

- **Laporan harian.** Bot mengirim jumlah stamp, member baru, dan reward pada jam yang dipilih pemilik.
- **Sembilan tombol pintas.** Pemilik bisa melihat data hari ini, 7 hari terakhir, reward, kasir, dan lainnya tanpa membuka dashboard.
- **Pertanyaan bebas.** AI hanya memilih topik yang cocok, lalu angkanya diambil dari database. Data pelanggan di database tidak dikirim ke AI.
- **Izin dan kredit.** Fitur AI hanya aktif jika pemilik mengizinkannya, dan pemakaiannya dibatasi kredit bulanan tiap bisnis.

## Pratinjau

Semua nama, nomor, dan angka pada gambar adalah data contoh.

### Dashboard bisnis

Dipakai pemilik usaha dan kasir. Kasir hanya melihat menu yang dibutuhkan untuk melayani pelanggan.

![Ringkasan aktivitas loyalitas di dashboard bisnis](docs/stampin/bisnis-ringkasan.jpg)

| Program | Member |
| :---: | :---: |
| ![Pengaturan desain kartu dan pratinjaunya](docs/stampin/bisnis-program.jpg) | ![Daftar member dengan level dan progres kartu](docs/stampin/bisnis-member.jpg) |
| Desain kartu, target stamp, reward, dan level | Data, level, dan progres kartu tiap member |
| **Analitik** | **Campaign** |
| ![Grafik retensi, progres kartu, dan status reward](docs/stampin/bisnis-analitik.jpg) | ![Rekomendasi campaign dan segmen pelanggan](docs/stampin/bisnis-campaign.jpg) |
| Kunjungan ulang, status reward, dan hari ramai | Rekomendasi Sapain dan segmen pelanggan |
| **Aktivitas** | **Masuk** |
| ![Riwayat stamp, reward, dan member baru](docs/stampin/bisnis-aktivitas.jpg) | ![Halaman masuk](docs/stampin/halaman-masuk.jpg) |
| Riwayat stamp dan reward beserta kasirnya | Satu halaman masuk untuk bisnis dan Super Admin |

### Sapain

| Pemilik memutuskan | Pesan sampai di kartu |
| :---: | :---: |
| <img src="docs/stampin/bisnis-sapain.jpg" alt="Usulan Sapain dengan alasan, penerima, pesan, dan tombol Setujui" width="640"> | <img src="docs/stampin/pelanggan-notifikasi.jpg" alt="Lonceng pelanggan berisi pesan bisnis dan notifikasi stamp" width="190"> |
| Alasan, penerima, dan pesan sebelum disetujui | Pesan bisnis dan notifikasi rutin di satu lonceng |

### Dashboard Super Admin

Dipakai pengelola Stampin untuk mengawasi semua bisnis. Data pelanggan milik bisnis tidak ditampilkan di sini.

![Ringkasan semua bisnis di dashboard Super Admin](docs/stampin/admin-ringkasan.jpg)

| Bisnis | Pembayaran |
| :---: | :---: |
| ![Daftar bisnis dengan paket, kuota member, dan status](docs/stampin/admin-bisnis.jpg) | ![Riwayat pembayaran simulasi](docs/stampin/admin-pembayaran.jpg) |
| Paket, kuota member, dan status tiap bisnis | Riwayat pembayaran simulasi |
| **Pengaturan** | **Daftar bisnis** |
| ![Pengaturan pendaftaran dan bisnis contoh](docs/stampin/admin-pengaturan.jpg) | ![Halaman pendaftaran bisnis](docs/stampin/halaman-daftar.jpg) |
| Buka atau tutup pendaftaran, dan catatan tindakan | Halaman yang diisi pemilik usaha baru |

### Halaman kartu pelanggan

Dibuka dari link di browser ponsel, tanpa mengunduh aplikasi.

| Buka kartu | Kartu dan level | Sisi stamp |
| :---: | :---: | :---: |
| ![Halaman kode OTP](docs/stampin/pelanggan-otp.jpg) | ![Kartu loyalitas dengan progres level](docs/stampin/pelanggan-kartu.jpg) | ![Sisi belakang kartu berisi stamp](docs/stampin/pelanggan-stempel.jpg) |
| Kode OTP saat pertama kali membuka link | Progres stamp, reward, dan level berikutnya | Putar kartu untuk melihat stamp |
| **QR kartu** | **Pilih wajah** | **Riwayat kartu** |
| ![QR kartu untuk dipindai kasir](docs/stampin/pelanggan-qr.jpg) | ![Profil pelanggan dengan sembilan pilihan wajah](docs/stampin/pelanggan-wajah.jpg) | ![Riwayat kartu yang sudah penuh](docs/stampin/pelanggan-riwayat.jpg) |
| Ditunjukkan ke kasir untuk mendapat stamp | Sembilan wajah, serta mode terang dan gelap | Kartu lama dan status reward |

Empat slide **Buka ceritamu**, yang bisa dibagikan sebagai gambar:

| 1. Kunjungan | 2. Hari andalan | 3. Julukan | 4. Level |
| :---: | :---: | :---: | :---: |
| ![Slide jumlah kunjungan](docs/stampin/slide-kunjungan.jpg) | ![Slide hari yang paling sering dikunjungi](docs/stampin/slide-hari.jpg) | ![Slide julukan pelanggan](docs/stampin/slide-julukan.jpg) | ![Slide kartu dan level pelanggan](docs/stampin/slide-level.jpg) |

## Teknologi

| Bagian | Yang dipakai |
| --- | --- |
| Tampilan | React 19, TypeScript, React Router 8, Vite 8 |
| Landing page dan kartu 3D | HTML, CSS, dan JavaScript tanpa framework |
| Database dan login | Supabase: PostgreSQL dengan Row Level Security, Auth |
| Fungsi server | Supabase Edge Functions |
| AI dan bot | Groq, Telegram Bot API |
| QR | `qrcode` untuk membuat, `jsQR` untuk memindai |
| Tes | Vitest dan PGlite |
| Hosting dan statistik | Vercel, Vercel Web Analytics (hanya di landing page) |

### Arsitektur

```mermaid
flowchart LR
  P[Pelanggan] --> K[Halaman kartu]
  O[Pemilik dan kasir] --> D[Dashboard bisnis]
  A[Super Admin] --> S[Halaman admin]
  K & D & S --> F[Fungsi database]
  F --> R[(PostgreSQL dengan RLS)]
  D & S --> U[Supabase Auth]
  D & T[Bot Telegram] --> E[Edge Functions]
  E --> F
  E --> G[Groq AI]
```

- **Aturan ada di database.** Aplikasi hanya memanggil fungsi PostgreSQL. Perhitungan stamp, reward, dan level tidak bergantung pada kode di browser.
- **Data terpisah per bisnis.** Row Level Security menyaring data menurut akun yang sedang masuk.
- **Tidak ada kunci rahasia di browser.** Aplikasi hanya memakai kunci publik Supabase. Kunci Groq dan token bot disimpan sebagai secret Edge Functions.

### Struktur folder

```text
app/
├── public/      landing page dan tampilan kartu 3D
├── src/         aplikasi React: halaman, komponen, dan logika
├── supabase/    skema, aturan database, Edge Functions, dan data contoh
└── tests/       tes aturan bisnis dan pemisahan data
docs/            panduan pemasangan dan gambar pratinjau
```

## Prasyarat sistem

| Kebutuhan | Keterangan |
| --- | --- |
| Node.js | Versi 22.22 atau lebih baru di jalur 22, atau versi 24 dan 26 |
| npm | Sudah termasuk dalam Node.js |
| Git | Untuk mengunduh kode |
| Supabase | Satu proyek kosong |
| Browser | Versi terbaru. Kamera hanya dibutuhkan untuk memindai QR |
| Groq dan bot Telegram | Opsional, untuk fitur AI dan laporan harian |

Untuk menjalankan tes saja, Supabase tidak dibutuhkan.

## Environment variables

Aplikasi membaca dua nilai dari `app/.env.local`. Salin contohnya dari [`app/.env.example`](app/.env.example).

| Nama | Wajib | Isi |
| --- | :---: | --- |
| `VITE_SUPABASE_URL` | Ya | Alamat proyek Supabase |
| `VITE_SUPABASE_ANON_KEY` | Ya | Kunci **publishable** atau **anon** |

Dua nilai berikut bersifat rahasia. Simpan di Supabase, pada **Edge Functions > Secrets**, bukan di `.env.local`.

| Nama | Wajib | Isi |
| --- | :---: | --- |
| `GROQ_API_KEY` | Untuk AI | API key dari Groq |
| `TELEGRAM_BOT_TOKEN` | Untuk Telegram | Token bot dari @BotFather |

> [!WARNING]
> Jangan memakai kunci **secret** atau **service_role** di `.env.local`. Semua nilai berawalan `VITE_` ikut terkirim ke browser.

## Memulai

1. Unduh kode dan pasang dependency.

   ```bash
   git clone https://github.com/qaysaraqeel/stampin.git
   cd stampin/app
   npm ci
   ```

2. Pasang database dan buat akun contoh dengan mengikuti [panduan pemasangan](docs/pemasangan.md).

3. Buat file konfigurasi, lalu isi kedua nilai Supabase.

   ```bash
   cp .env.example .env.local
   ```

4. Jalankan aplikasi, lalu buka <http://localhost:5173>.

   ```bash
   npm run dev
   ```

Perintah lain, dijalankan dari folder `app`:

| Perintah | Kegunaan |
| --- | --- |
| `npm test` | Menjalankan tes aturan bisnis dan pemisahan data di PostgreSQL lokal |
| `npm run build` | Memeriksa tipe dan membuat versi produksi |
| `npm run hp` | Membuka aplikasi dari ponsel di Wi-Fi yang sama, port 5174 |

AI dan Telegram bisa diaktifkan belakangan. Langkahnya ada di panduan yang sama.

## Contoh penggunaan

Alur dari pendaftaran sampai stamp pertama:

1. **Daftar.** Buka [halaman pendaftaran](https://stampin-swart.vercel.app/daftar), isi data bisnis, lalu tekan **Bayar (simulasi)**. Tidak ada uang yang ditagih.
2. **Atur kartu.** Pilih desain, target stamp, dan reward.
3. **Tambah member pertama.** Isi nama dan nomor WhatsApp. Stampin menampilkan QR dan link kartunya.
4. **Buka kartu pelanggan.** Buka link itu, lalu masukkan kode OTP demo.
5. **Beri stamp.** Pilih **Coba scan** di dashboard, pindai QR kartu atau ketik 12 digit Card ID, lalu tekan **Konfirmasi stamp**. Kartu pelanggan ikut berubah.
6. **Tukar reward.** Setelah kartu penuh, pindai lagi, pilih **Tukar**, lalu **Tukar reward**.

## Akun demo

Cara tercepat adalah membuka [stampin-swart.vercel.app](https://stampin-swart.vercel.app) dan mencoba bagian **Demo**. Dashboard dan kartu pelanggan di sana tidak membutuhkan akun.

| Peran | Cara masuk |
| --- | --- |
| Pemilik bisnis | Buat akun sendiri di [halaman pendaftaran](https://stampin-swart.vercel.app/daftar) |
| Pelanggan | Buka link kartu dari member yang kamu buat, lalu pakai kode OTP `246810` |
| Super Admin | Tidak dibagikan, karena akun ini bisa mengubah data semua bisnis |

> [!IMPORTANT]
> Jangan masukkan data pelanggan asli atau password yang kamu pakai di tempat lain.

### Batasan demo

| Berjalan sungguhan | Masih simulasi |
| --- | --- |
| Login, pendaftaran, dan pemisahan data antarbisnis | Pembayaran paket |
| Member, stamp, reward, level, dan riwayat | Kode OTP lewat WhatsApp |
| Scan QR dengan kamera | Lupa dan ganti password |
| Notifikasi dan campaign di kartu pelanggan | Pembelian kredit AI |
| Sapain, agen AI dengan persetujuan pemilik | |
| Analitik dan ekspor CSV | |
| Laporan dan tanya jawab di Telegram | |
| Draf pesan campaign dari AI | |

## Lisensi dan ucapan terima kasih

Proyek ini belum memakai lisensi open source. Hak cipta kode tetap milik pembuatnya, jadi minta izin sebelum memakai atau menyebarkannya kembali.

Dibuat oleh Qesar ([@qaysaraqeel](https://github.com/qaysaraqeel)).

Stampin dibangun dengan bantuan proyek berikut:

- **Lisensi MIT:** [React](https://react.dev), [React Router](https://reactrouter.com), [Vite](https://vite.dev), [Vitest](https://vitest.dev), [supabase-js](https://github.com/supabase/supabase-js), dan [node-qrcode](https://github.com/soldair/node-qrcode).
- **Lisensi Apache 2.0:** [TypeScript](https://www.typescriptlang.org), [jsQR](https://github.com/cozmo/jsQR), dan [PGlite](https://pglite.dev).
- **Layanan:** [Supabase](https://supabase.com), [Vercel](https://vercel.com), [Groq](https://groq.com), dan [Telegram](https://telegram.org).

Logo dan merek lain adalah milik pemiliknya masing-masing.
