# Panduan pemasangan

## 1. Pasang database

Buat proyek kosong di [Supabase](https://supabase.com). Buka **SQL Editor**, lalu jalankan isi file dari `app/supabase` satu per satu dengan urutan ini:

1. `migrations/0001_schema.sql`
2. `migrations/0002_functions.sql`
3. `migrations/0003_delete_campaign.sql`
4. `seed.sql`

Supabase dapat menampilkan peringatan karena file tersebut memuat perintah `truncate` atau `delete`. Jalankan hanya pada proyek yang masih kosong.

## 2. Buat akun bisnis contoh

Di **Authentication > Users > Add user**, buat satu akun dengan **Auto Confirm User** aktif. Pastikan ini satu-satunya akun, karena langkah berikutnya menyambungkannya ke bisnis contoh Cumi Hitam Pak Kris.

## 3. Aktifkan banyak bisnis

Jalankan sepuluh file berikut di **SQL Editor**:

1. `migrations/0004_many_businesses.sql`
2. `migrations/0005_signup.sql`
3. `migrations/0006_admin.sql`
4. `migrations/0007_faces.sql`
5. `migrations/0008_live_samples.sql`
6. `migrations/0009_ai_credits.sql`
7. `migrations/0010_telegram.sql`
8. `migrations/0011_telegram_answers.sql`
9. `migrations/0012_story.sql`
10. `migrations/0013_sapain.sql`

Untuk mencoba pendaftaran bisnis, buka **Authentication > Sign In / Providers**. Nyalakan **Allow new users to sign up** dan matikan **Confirm email**. Pengaturan ini hanya untuk demo, karena siapa pun dapat mendaftar tanpa membuktikan emailnya.

## 4. Buat Super Admin

Buat akun lain di **Authentication > Users**, lalu jalankan perintah ini dengan email akun tersebut:

```sql
insert into private.platform_admins
select id from auth.users where email = 'EMAIL_ADMIN'
returning user_id;
```

Hasilnya harus satu baris. Akun ini masuk lewat halaman yang sama dan langsung diarahkan ke `/admin`.

## 5. Sambungkan aplikasi

Isi `app/.env.local`:

| Nama | Isi |
| --- | --- |
| `VITE_SUPABASE_URL` | Alamat proyek Supabase |
| `VITE_SUPABASE_ANON_KEY` | Kunci **publishable** atau **anon** |

Jangan memakai kunci **secret** atau **service_role**, karena nilai di file ini ikut terkirim ke browser.

## 6. Aktifkan draft pesan AI

Pasang fungsi server dari folder `app/supabase/functions/draft-message` dengan nama `draft-message` dan pemeriksaan JWT bawaan dimatikan. Fungsi ini memeriksa sendiri bahwa pemanggilnya owner yang sudah masuk.

Buat API key di [Groq](https://console.groq.com/keys), lalu simpan di **Edge Functions > Secrets** dengan nama `GROQ_API_KEY`. Jangan menyimpannya di `.env.local`.

Batas permintaan untuk seluruh Stampin ada di `private.platform_settings.ai_daily_limit`, bawaannya 90 per 24 jam. Setiap owner masih perlu mengaktifkan AI di **Settings > Telegram & AI**.

Untuk agen Sapain, pasang juga folder `app/supabase/functions/sapain` dengan nama `sapain` dan pengaturan yang sama. Kuncinya memakai `GROQ_API_KEY` yang sama. Sapain aktif secara bawaan setelah owner memberi izin AI. Mematikannya di **Settings > Telegram & AI**.

Riwayat contoh Sapain untuk Kedai Bumi terisi bersama migrasinya. Untuk bisnis demo utama, jalankan sekali di SQL Editor: `select private.sample_sapain(1);`. Perintah ini juga menambah beberapa kunjungan contoh, jadi jangan diulang pada data yang sama. Tombol reset demo menjalankannya sendiri.

## 7. Aktifkan laporan harian Telegram

1. Buat bot lewat **@BotFather** di Telegram, lalu simpan tokennya di **Edge Functions > Secrets** dengan nama `TELEGRAM_BOT_TOKEN`.
2. Pasang fungsi server dari folder `app/supabase/functions/telegram` dengan nama `telegram` dan pemeriksaan JWT bawaan dimatikan. Fungsi ini memeriksa sendiri siapa pemanggilnya.
3. Ganti `PROJECT_REF` di `app/supabase/telegram_schedule.sql`, lalu jalankan di SQL Editor. File ini memasang jadwal yang memeriksa laporan setiap 5 menit.

Bot disambungkan ke fungsi server secara otomatis saat owner pertama kali menekan **Hubungkan** di **Settings > Telegram & AI**. Satu bot dipakai untuk semua bisnis.

Owner yang terhubung bisa menekan tombol di bot, misalnya **Hari ini** atau **Hampir reward**, atau mengetik pertanyaan. Tombol gratis, sedangkan pertanyaan bebas memakai 1 kredit AI. Bot hanya membaca data.
