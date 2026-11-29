# Ciel Store

Toko aplikasi premium dengan akun pembeli: daftar/masuk dulu, isi saldo lewat QRIS, lalu pilih produk dan tekan Order — akun terkirim otomatis. Pembayaran hanya memakai saldo. Tidak ada OTP — pesanan terikat akun yang masuk, dan riwayat pesanan tersimpan di akun.

Situs live: https://cielnxz.vayrei.us.ci

Kodenya satu proses Node.js: Express dengan template EJS yang dirender di server, tanpa build step. Semua data — akun, pesanan, dan pengaturan — disimpan di database Postgres di [Supabase](https://supabase.com) lewat driver `pg` (lihat `lib/db.js`), tanpa file database lokal. Invoice QRIS dan katalog aplikasi premium (`/api/prem/*`) diambil dari API [Dongtube](https://dongtube.us.ci).

## Tampilan

![Beranda](docs/preview/landing.png)
![Login](docs/preview/login.png)
![Daftar](docs/preview/register.png)
![Isi Saldo](docs/preview/deposit.png)
![Pesanan](docs/preview/orders.png)
![Profil](docs/preview/profile.png)
![Panel Admin](docs/preview/admin.png)

Foto di `docs/preview/` diambil dari situs live. `otp.png` di folder itu sudah tidak berlaku lagi (OTP sudah dihapus) dan akan dihapus.

## Fitur

- Toko aplikasi premium: 49 aplikasi (streaming, musik, editing, VPN, AI, produktivitas) dengan pencarian, filter kategori, filter instan, dan urutan harga termurah/termahal/nama. Kartu produk menampilkan logo aplikasi, lencana Instan, harga "mulai", dan pil stok live.
- Harga & stok instan real-time: harga live berasal dari modal Dongtube + markup tetap (default Rp5.000, diatur dari panel admin sebagai angka ribuan: 5 berarti +Rp5.000, 10 berarti +Rp10.000), tanpa pembulatan; CapCut memakai harga tetap Padlet lewat `fixedPrice`. Katalog di-cache server hanya 15 detik (`lib/pay2.js`, panggilan bersamaan digabung jadi satu fetch). Halaman detail produk menampilkan stok segar dari `GET /api/prem/stock/{id}` saat dibuka dan mem-polling `GET /api/live/produk/:id` tiap 20 detik; halaman Toko mem-polling `GET /api/live/toko` tiap 30 detik (satu panggilan untuk semua 49 produk, hasil di-cache server 20 detik). Saat Order ditekan, server mengambil katalog segar tanpa cache lalu mengecek stok segar sekali lagi sebelum saldo dipotong; stok habis ditolak 409 sebelum ada uang yang bergerak. Harga/stok varian instan di `lib/products.js` hanya fallback saat Dongtube tidak terjangkau, bukan sumber kebenaran. Dua varian yang memakai satu pool stok Dongtube yang sama dihitung sekali, bukan dijumlah ganda.
- Akun pembeli: daftar (username, email, password) dan masuk — order hanya bisa dibuat setelah masuk. Sesi disimpan di database (`web_sessions`), password di-hash scrypt.
- Pembayaran hanya memakai saldo: saldo diisi lewat QRIS di halaman Isi Saldo (minimal `MIN_DEPOSIT`, default Rp10.000), masuk otomatis begitu invoice lunas (kredit sekali, polling ganda tidak menggandakan). Order langsung dikirim ke provider begitu dibuat; kalau provider gagal setelah saldo terpotong, saldo kembali penuh otomatis.
- Checkout: pilih paket, tekan Order — saldo terpotong dan akun tampil otomatis di halaman pembayaran begitu penyedia mengirimnya. Pesanan berstatus `pending`/`submitting` terus dipolling sampai ada hasil akhir, jadi akun tidak hilang. Tidak ada nomor WhatsApp pembeli — pesanan terikat akun yang masuk.
- Produk non-instan dipesan manual lewat WhatsApp admin (teks pesanan huruf kecil semua dan diakhiri " ciel").
- Riwayat pesanan per akun di menu Pesanan; halaman pembayaran dan Pesanan memeriksa status otomatis.
- Panel admin: ringkasan penjualan, saldo Dongtube live, markup, daftar pesanan beserta akun yang terkirim, ubah harga varian manual (tersimpan di `web_price_overrides`, varian instan tidak bisa di-override). Panel tidak ditautkan di mana pun; tautannya di navigasi samping hanya tampil bila akun yang masuk ber-role admin. Akun biasa yang masuk ditolak 403, pengunjung yang belum masuk diminta login Basic Auth (401), dan halaman admin dikirim dengan header `X-Robots-Tag: noindex, nofollow`.
- Akses admin tiga cara (salah satu cukup): akun toko ber-role admin, HTTP Basic Auth (`ADMIN_USERNAME` + `ADMIN_PASSWORD`), atau masuk lewat form `/login` biasa dengan kredensial yang sama (akun admin dibuat otomatis di database saat pertama kali dipakai).
- Warna aksen situs biru (`--brand` #2563eb); hijau dan kuning tidak dipakai untuk aksen. Hijau hanya tersisa untuk status sukses/lunas. Tema gelap default, tombol terang/gelap berpindah instan (tanpa transisi) dan tersimpan di localStorage; kotak pencarian hero selalu hitam di kedua tema.
- Judul hero di beranda berputar (tagline berganti tiap 3,5 detik) — tanpa awalan nama toko.
- Deskripsi produk di halaman detail tertutup secara default (klik untuk membuka).
- Meta Open Graph + Twitter Card di semua halaman (judul, deskripsi, `og:url`, gambar `public/img/og.jpg` 1600x900); tiap produk memakai judul dan deskripsi produknya sendiri. Gambar OG disimpan sebagai `public/img/og.jpg.b64` dan disajikan lewat rute `GET /img/og.jpg`.
- Responsif dengan navigasi samping: di desktop sidebar tetap di kiri (Beranda, Toko, Pesanan, Cara order, Isi Saldo, Profil), di HP jadi drawer dari tombol hamburger di bar atas. Konten memakai lebar penuh di HP/tablet dan baru dibatasi max 1152px di desktop.

## Kebutuhan

- Node.js 18 atau lebih baru, dijalankan dan diuji di Node 24.
- Layanan [Dongtube](https://dongtube.us.ci) yang berjalan, untuk pembayaran QRIS dan produk premium.
- API key Dongtube yang berlaku (`PAY2_API_KEY`), dipakai untuk invoice dan order premium.
- Proyek [Supabase](https://supabase.com) gratis untuk database Postgres (lihat "Database (Supabase)" di bawah).
- nginx di depan proses untuk produksi.
- Akun Vercel kalau dijalankan sebagai fungsi serverless.

## Menjalankan di lokal

1. Ambil kode dan pasang dependensi:

   ```bash
   git clone https://github.com/Seiaaxn/cielxnzvp.git
   cd cielxnzvp
   npm install
   ```

2. Salin template environment:

   ```bash
   cp .env.example .env
   ```

3. Isi `.env`. Isi minimal `PAY2_API_KEY`, `DATABASE_URL` (lihat "Database (Supabase)" di bawah), dan `SESSION_SECRET`. Base URL Dongtube sudah dikodekan di `lib/pay2.js`.

4. Jalankan:

   ```bash
   npm start
   ```

   Lalu buka [http://localhost:3002](http://localhost:3002). Tabel dibuat sendiri di Supabase saat boot pertama, jadi tidak ada langkah SQL manual.

5. Tes otomatis (tanpa Supabase live dan tanpa API Dongtube live — memakai pg-mem dan stub):

   ```bash
   npm test
   ```

## Variabel environment

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| PORT | tidak | Port HTTP internal, default 3002. Tidak dipakai di Vercel. |
| SITE_NAME | tidak | Nama situs di judul dan footer, default Ciel Store. |
| STORE_WA | tidak | Nomor WhatsApp admin/CS, default 6285863756942. |
| DATABASE_URL | ya | Connection string Postgres Supabase (lihat "Database (Supabase)"). Tanpa ini server masuk mode perawatan 503. |
| PAY2_API_KEY | ya | API key Dongtube (`https://dongtube.us.ci`) untuk invoice QRIS dan produk premium. Tidak menyentuh database. |
| SESSION_SECRET | ya | Kunci rahasia sesi login (express-session). Isi nilai acak yang panjang — kalau bocor, sesi siapa pun bisa dipalsukan. |
| ADMIN_USERNAME | tidak | Username admin env. Dipakai untuk masuk lewat form `/login` biasa dan untuk Basic Auth di `/admin`. Bila kosong, kedua cara ini tidak aktif. `ADMIN_EMAIL` tidak dipakai. |
| ADMIN_PASSWORD | tidak | Password admin env, pasangan `ADMIN_USERNAME`. |
| MIN_DEPOSIT | tidak | Nominal minimum isi saldo dalam rupiah, default 10000. |
| DEFAULT_MARKUP_K | tidak | Markup awal dalam ribuan rupiah, default 5 (+Rp5.000). |

Tidak ada variabel untuk file database lokal. Seluruh akses database berjalan lewat `DATABASE_URL` ke Supabase di atas.

## Alur beli aplikasi premium

1. Pembeli daftar dan masuk. Order hanya bisa dibuat setelah masuk.
2. Pembeli isi saldo di menu Isi Saldo (minimal Rp10.000): server membuat invoice QRIS lewat `GET /api/v1/invoice?amount=`; begitu invoice lunas (`GET /api/v1/invoice/status?invoice_id=`), saldo masuk ke akun — sekali saja, tidak peduli berapa kali status dicek.
3. Pembeli memilih aplikasi dan varian di Toko. Varian bertanda Instan dicocokkan ke katalog live Dongtube (`lib/premium.js`, berdasarkan nama produk dan durasi varian); harga yang ditagih adalah harga jual live saat itu, dan stok yang tampil adalah stok segar dari `GET /api/prem/stock/{id}`.
4. Pembeli menekan Order. Server mengambil katalog segar tanpa cache, mengecek stok segar sekali lagi, lalu memotong saldo secara atomik; stok habis ditolak 409 sebelum ada uang yang bergerak. Setelah itu order langsung dikirim ke `POST /api/prem/order`.
5. Begitu penyedia mengonfirmasi sukses, akun tampil di halaman pembayaran dan di menu Pesanan. Status `pending`/`submitting`/`submission_unknown` terus dipolling sampai terminal. Bila penyedia mengembalikan status gagal, pesanan ditandai gagal dan saldo kembali penuh otomatis.
6. Varian tanpa pasangan di katalog live hanya bisa dipesan manual lewat WhatsApp (tombol Order WA di halaman produk).

## Deploy ke VPS

### PM2

```bash
npm ci
pm2 start server.js --name ciel-store
pm2 save
pm2 startup
```

Ikuti perintah yang dicetak `pm2 startup` supaya service ikut hidup lagi setelah reboot.

### systemd

Berkas `/etc/systemd/system/ciel-store.service`:

```ini
[Unit]
Description=Ciel Store website
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/ciel-store
EnvironmentFile=/opt/ciel-store/.env
ExecStart=/usr/bin/node server.js
Restart=on-failure
User=www-data

[Install]
WantedBy=multi-user.target
```

User di `User=` cukup punya akses baca tulis ke folder proyek. Tidak ada file database yang perlu dibagikan ke proses.

```bash
systemctl daemon-reload
systemctl enable --now ciel-store
```

### nginx

```nginx
server {
    listen 80;
    server_name toko.example.com;

    location / {
        proxy_pass http://127.0.0.1:3002;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Aplikasi sudah menyetel trust proxy, jadi cookie Secure terpasang sendiri begitu ada HTTPS di depan. Sertifikatnya diterbitkan dengan:

```bash
certbot --nginx -d toko.example.com
```

## Database (Supabase)

1. Buat proyek gratis di [Supabase](https://supabase.com) (tier gratis, tanpa kartu kredit).
2. Di dashboard proyek, buka **Settings -> Database -> Connection string**, pilih **Session pooler** (port 5432), salin URL-nya.
3. Isi `DATABASE_URL` di `.env` (lokal) dan di Environment Variables Vercel (Production) dengan URL itu.
4. Restart server / redeploy. Tabel `web_users`, `web_sessions`, `web_deposits`, `web_prem_orders`, `web_settings`, dan `web_price_overrides` dibuat otomatis saat boot pertama — tidak ada SQL manual.

Pakai URL **Session pooler**, bukan Direct connection: pooler menjaga jumlah koneksi tetap kecil, dan kode ini juga membatasi pool ke 2 koneksi, supaya fungsi serverless Vercel tidak menghabiskan batas koneksi Postgres.

Keamanan API Supabase: nyalakan Row Level Security (RLS) di semua tabel di atas lewat SQL Editor — tanpa policy apa pun, supaya API publik Supabase tidak bisa membaca tabel. Aplikasi tetap jalan karena konek langsung sebagai role `postgres`, yang melewati RLS:

```sql
ALTER TABLE public.web_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_prem_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_price_overrides ENABLE ROW LEVEL SECURITY;
```

Jadikan akun pemilik admin lewat SQL di Supabase (ganti dengan email akun yang sudah terdaftar):

```sql
UPDATE web_users SET role='admin' WHERE email='email-kamu';
```

## Deploy ke Vercel

Di Vercel tidak ada layanan tambahan: yang dibundel hanya kode, view, dan berkas statis lewat `includeFiles` di `vercel.json`, sedangkan database tinggal di Supabase, sama seperti VPS. Karena itu tidak ada driver database lokal, file lokal, atau layanan antre yang perlu dipasang di VPS.

Push repo ini ke GitHub, lalu import di dashboard Vercel dengan framework Other. Environment variables yang diisi:

- `DATABASE_URL`, `PAY2_API_KEY`, `SESSION_SECRET`: sama seperti VPS.
- `ADMIN_USERNAME`, `ADMIN_PASSWORD`: untuk masuk admin (lewat `/login` atau Basic Auth `/admin`).
- `SITE_NAME`, `STORE_WA`, `DEFAULT_MARKUP_K`, `MIN_DEPOSIT`: opsional, sama seperti VPS.

`PORT` tidak dipakai di Vercel.

`server.js` diekspor berbentuk function agar sah sebagai entry backend loader Vercel, lalu melayani semua path tanpa konfigurasi routing tambahan. Internal rewrite sengaja tidak dipakai karena mengubah respons redirect 302 menjadi 307, dan 307 membuat browser mengulang POST yang sama sehingga formulir bisa berputar tanpa henti. Views dan gambar ikut masuk bundel fungsi lewat `includeFiles`.

Terakhir, deploy lewat tombol di dashboard atau `vercel --prod`. Dua hal yang beda dari VPS: rate limit memakai memori per instance sehingga batasnya berlaku per proses, bukan global, dan boot gagal non-koneksi dibalas 503 oleh fungsi alih-alih menghentikan proses.

## Database — cara kerja

- Seluruh akses database lewat driver `pg` ke Postgres Supabase (`lib/db.js`, connection string di `DATABASE_URL`). Tidak ada file database lokal.
- Tabel `web_users` (akun, termasuk `balance` dan `role`), `web_sessions` (sesi login), `web_deposits` (invoice isi saldo), `web_prem_orders` (pesanan, terikat akun lewat `user_id` plus nomor WhatsApp pembeli), `web_settings` (markup, penanda instance), dan `web_price_overrides` (override harga varian manual dari panel admin) dibuat otomatis saat boot pertama. Migrasi dari skema lama juga jalan otomatis dan idempoten.
- Kalau koneksi ke database gagal (jaringan mati, timeout, password salah, database tidak ada), semua permintaan ditolak dengan halaman perawatan 503, termasuk berkas statis. Proses tetap berjalan dan mengulang percobaan saat permintaan masuk, paling cepat tiap 3 detik, sampai ada percobaan koneksi yang berhasil. Setelah itu permintaan berikutnya jalan normal kembali.
- Query yang salah (SQL salah, unique violation) dilempar apa adanya sebagai kesalahan pemakaian, tanpa menandai koneksi sebagai putus.
- Setiap panggilan database berbatas waktu (5 detik koneksi, 8 detik statement). Menggantung tidak pernah dibiarkan berjalan: berujung halaman perawatan yang jujur, bukan fungsi Vercel yang dibunuh sebelum sempat membalas.
- Boot gagal karena SQL salah atau konfigurasi bukan karena koneksi dianggap fatal: di VPS proses langsung berhenti dan disalakan lagi oleh systemd, di Vercel fungsi membalas 503.

## Keamanan produksi

- Panel admin bisa dibuka tiga cara (salah satu cukup): akun toko ber-role admin (`UPDATE web_users SET role='admin' WHERE email='...';`), HTTP Basic Auth (`ADMIN_USERNAME` + `ADMIN_PASSWORD`), atau masuk lewat form `/login` dengan kredensial yang sama. Jadikan akun pemilik admin sebelum situs dibuka ke publik.
- Pembuatan order dibatasi rate limit per IP, 10 percobaan tiap 5 menit; login 20 percobaan tiap 5 menit.
- API key Dongtube tidak pernah disimpan di frontend atau file publik — hanya di environment server.
- Nyalakan RLS di semua tabel Supabase (lihat "Database (Supabase)") supaya API publik Supabase tidak bisa membaca data toko.

## Struktur berkas

```text
ciel-store/
├── server.js            rute, akun (login wajib), checkout saldo, QRIS deposit, admin, gerbang perawatan, entry VPS dan Vercel
├── lib/
│   ├── db.js            klien Postgres (Supabase), seluruh akses database lewat driver pg
│   ├── pay2.js          klien API Dongtube: invoice QRIS + endpoint premium /api/prem/*
│   ├── premium.js       harga jual (modal + markup), pencocokan varian instan ke katalog live, stok segar
│   └── products.js      katalog 49 aplikasi premium
├── views/
│   ├── partials/        header, footer, sidebar (navigasi samping), tokens (tema), motion (animasi)
│   └── pages/           landing (beranda), toko, produk, order (saldo), pesanan, cara-order, terms, admin, login, register, profile, deposit
├── public/img/          logo toko, og.jpg (disimpan sebagai og.jpg.b64, disajikan lewat GET /img/og.jpg)
├── public/assets/       ikon aplikasi premium
├── docs/preview/        tangkapan layar situs live untuk README
├── scripts/
│   └── verify-supabase.js  tes end-to-end (pg-mem + stub Dongtube), jalankan: npm test
├── .env.example         template environment
├── vercel.json          routing dan konfigurasi fungsi Vercel
└── package.json
```

## Lisensi

MIT, lihat berkas `LICENSE`.
