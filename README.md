<div align="center">

<img src="docs/stampin/logo-app.svg" alt="Logo Stampin" width="112">

# Stampin

**Kartu loyalitas digital untuk bisnis F&B.**<br>
Kunjungan sederhana, hubungan yang bermakna.

**[Buka demo](https://stampin-swart.vercel.app)** · [Fitur](#fitur) · [Pratinjau](#pratinjau) · [Arsitektur](#arsitektur) · [Menjalankan proyek](#menjalankan-proyek)

![React](https://img.shields.io/badge/React_19-20232a?logo=react&logoColor=61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite_8-646cff?logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-1c1c1c?logo=supabase&logoColor=3ecf8e)
![Vercel](https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white)
![Telegram](https://img.shields.io/badge/Telegram_Bot-26a5e4?logo=telegram&logoColor=white)

</div>

<a href="https://stampin-swart.vercel.app"><img src="docs/stampin/landing.jpg" alt="Landing page Stampin dengan kartu loyalitas 3D"></a>

## Tentang Stampin

Kartu stamp kertas mudah hilang, dan pemilik usaha tidak tahu siapa pelanggan yang kembali. Stampin memindahkan kartu itu ke ponsel pelanggan tanpa perlu mengunduh aplikasi. Pemilik usaha mendapat data kunjungan, reward, dan pelanggan yang mulai jarang datang.

Proyek ini masih berupa demo MVP.

## Fitur

| Pengguna | Yang bisa dilakukan |
| --- | --- |
| **Pelanggan** | Membuka kartu dari link pribadi, melihat progres stamp, level, dan reward, menampilkan QR ke kasir, serta memilih satu dari sembilan wajah sebagai avatar. |
| **Pemilik dan kasir** | Memindai kartu dengan kamera, memberi stamp, menukar reward, mengelola member, dan mengatur desain kartu. |
| **Pemilik** | Membaca analitik kunjungan, memilih segmen pelanggan, menyiapkan campaign dengan draf dari AI, serta menerima laporan harian di Telegram. |
| **Super Admin** | Memantau semua bisnis, melihat pembayaran, menangguhkan bisnis, serta membuka atau menutup pendaftaran. |

Kartu di ponsel pelanggan ikut berubah beberapa detik setelah kasir memberi stamp. Saat kartu penuh, pelanggan mendapat reward dan naik level.

### Bot Telegram dan AI

- **Laporan harian.** Bot mengirim jumlah stamp, member baru, dan reward pada jam yang dipilih pemilik.
- **Sembilan tombol pintas.** Pemilik bisa melihat data hari ini, 7 hari terakhir, reward, kasir, dan lainnya tanpa membuka dashboard.
- **Pertanyaan bebas.** AI hanya memilih topik yang cocok, lalu angkanya diambil dari database. Data pelanggan di database tidak dikirim ke AI.
- **Izin dan kredit.** Fitur AI hanya aktif jika pemilik mengizinkannya, dan pemakaiannya dibatasi kredit bulanan tiap bisnis.

## Pratinjau

### Dashboard bisnis

![Ringkasan aktivitas loyalitas bisnis](docs/stampin/overview.jpg)

| Desain kartu | Analitik |
| :---: | :---: |
| ![Pengaturan desain kartu dan pratinjaunya](docs/stampin/program.jpg) | ![Grafik retensi dan progres kartu](docs/stampin/analytics.jpg) |
| **Campaign** | **Super Admin** |
| ![Rekomendasi campaign dan segmen pelanggan](docs/stampin/campaigns.jpg) | ![Ringkasan semua bisnis](docs/stampin/admin.jpg) |
| **Masuk** | **Daftar bisnis** |
| ![Halaman masuk](docs/stampin/masuk.jpg) | ![Halaman pendaftaran bisnis](docs/stampin/daftar.jpg) |

### Kartu pelanggan

<p align="center"><img src="docs/stampin/kartu-pelanggan.jpg" alt="Kartu loyalitas di ponsel pelanggan" width="300"></p>

Semua nama, nomor, dan angka pada gambar adalah data contoh.

## Mencoba demo

Buka **[stampin-swart.vercel.app](https://stampin-swart.vercel.app)**. Dashboard dan kartu pelanggan bisa dicoba langsung di bagian Demo tanpa membuat akun.

Jangan masukkan data pelanggan asli. Kode OTP masih simulasi dan tampil di layar.

### Batasan demo

| Berjalan sungguhan | Masih simulasi |
| --- | --- |
| Login, pendaftaran, dan pemisahan data antarbisnis | Pembayaran paket |
| Member, stamp, reward, level, dan riwayat | Kode OTP |
| Scan QR dengan kamera | Pesan dan campaign WhatsApp |
| Analitik dan ekspor CSV | Lupa dan ganti password |
| Laporan dan tanya jawab di Telegram | Pembelian kredit AI |
| Draf pesan campaign dari AI | |

## Arsitektur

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

## Menjalankan proyek

Butuh Node.js 22.22 atau lebih baru dan satu proyek Supabase kosong.

```bash
cd app
npm ci
cp .env.example .env.local
npm run dev
```

Isi `.env.local` dan pasang database lebih dulu dengan [panduan pemasangan](docs/pemasangan.md). Setelah itu, buka <http://localhost:5173>. AI dan Telegram bersifat opsional; langkahnya ada di panduan yang sama.

### Tes

```bash
npm test
```

Tes menjalankan file database yang sama di PostgreSQL lokal (PGlite), jadi tidak membutuhkan Supabase.

## Pembuat

Dibuat oleh Qesar ([@qaysaraqeel](https://github.com/qaysaraqeel)).
