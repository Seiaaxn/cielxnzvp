# Ciel Store

Toko aplikasi premium dengan akun pembeli: daftar/masuk dulu, isi saldo, lalu pilih produk dan tekan Order — akun terkirim otomatis. Pembayaran hanya memakai saldo (seperti alur OTP dulu). Tidak ada OTP — pesanan terikat akun yang masuk, dan riwayat pesanan tersimpan di akun.

Kodenya satu proses Node.js: Express dengan template EJS yang dirender di server, tanpa build step. Semua data — akun, pesanan, dan pengaturan — disimpan di database Postgres di [Supabase](https://supabase.com) lewat driver `pg` (lihat `lib/db.js`), tanpa file database lokal. Invoice QRIS dan katalog aplikasi premium (`/api/prem/*`) diambil dari API [Dongtube](https://dongtube.us.ci). Basis kode yang dipakai di VPS dan Vercel sama persis, tanpa layanan tambahan di VPS.

## Fitur

- Toko aplikasi premium: 51 aplikasi (streaming, musik, editing, VPN, AI, produktivitas) dengan pencarian, filter kategori, dan filter instan. Tampilan kartu produk ala landing: ubin warna aplikasi + ubin ikon putih, lencana Instan, harga "mulai", tombol Order.
- Warna aksen situs biru (`--brand` #2563eb, seperti landing); hijau dan kuning tidak dipakai untuk aksen (tombol Order WA, badge Instan, pil stok, tombol Isi Saldo, dan centang varian semuanya biru). Hijau hanya tersisa untuk status sukses/lunas.
- Judul hero di beranda berputar (tagline berganti tiap 3,5 detik: "Nyari aplikasi premium? Murah, aman, dan terpercaya?", "Aplikasi premium, instan otomatis.", dst.) — tanpa awalan "Ciel Store —".
- Deskripsi produk di halaman detail tertutup secara default (klik untuk membuka).
- Meta Open Graph + Twitter Card di semua halaman (judul, deskripsi, `og:url`, gambar `public/img/og.jpg` 1600x900); tiap produk memakai judul dan deskripsi produknya sendiri.
- Akun pembeli: daftar (username, email, password) dan masuk — order hanya bisa dibuat setelah masuk. Sesi disimpan di database (`web_sessions`), password di-hash scrypt.
- Pembayaran hanya memakai saldo: saldo diisi lewat QRIS di halaman Isi Saldo (minimal `MIN_DEPOSIT`, default Rp10.000), masuk otomatis begitu invoice lunas. Order langsung dikirim ke provider begitu dibuat; kalau provider gagal setelah saldo terpotong, saldo kembali penuh otomatis.
- Checkout: pilih paket, tekan Order — saldo terpotong dan akun tampil otomatis di halaman pembayaran begitu penyedia mengirimnya. Tidak ada nomor WhatsApp pembeli — pesanan terikat akun yang masuk.
- Harga jual live dari modal Dongtube + markup (default 30%, diatur dari panel admin), dibulatkan ke atas ke Rp500.
- Produk non-instan dipesan manual lewat WhatsApp admin.
- Riwayat pesanan per akun di menu Pesanan; halaman pembayaran dan Pesanan memeriksa status otomatis.
- Panel admin (akun admin): ringkasan penjualan, markup, daftar pesanan beserta akun yang terkirim. Panel tidak ditautkan di footer; di navigasi samping tautannya hanya tampil bila akun yang masuk ber-role admin. Akun biasa (yang masuk lewat login toko) selalu ditolak 403, dan halaman admin dikirim dengan header `X-Robots-Tag: noindex, nofollow`.
- Responsif dengan navigasi samping: di desktop sidebar tetap di kiri (Beranda, Toko, Pesanan, Cara order, Isi Saldo, Profil), di HP jadi drawer dari tombol hamburger di bar atas. Konten memakai lebar penuh di HP/tablet (padding 12px, tanpa kunci 480px di tengah layar) dan baru dibatasi max 1152px di desktop; sidebar hitam seperti referensi.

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
   git clone https://github.com/hanzywaifu-coder/dongtube-web.git
   cd dongtube-web
   npm install
   ```

2. Salin template environment:

   ```bash
   cp .env.example .env
   ```

3. Isi `.env`. Isi minimal `PAY2_API_KEY`, `DATABASE_URL` (lihat "Database (Supabase)" di bawah), dan `SESSION_SECRET`. Panel admin dibuka dengan akun toko ber-role admin, bukan password terpisah. Base URL Dongtube sudah dikodekan di `lib/pay2.js`.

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
| MIN_DEPOSIT | tidak | Nominal minimum isi saldo dalam rupiah, default 10000. |
| DEFAULT_MARKUP_PERCENT | tidak | Markup awal dalam persen, default 30. |

Tidak ada variabel untuk file database lokal. Seluruh akses database berjalan lewat `DATABASE_URL` ke Supabase di atas.

## Alur beli aplikasi premium

1. Pembeli memilih aplikasi dan varian di Toko. Varian bertanda Instan dicocokkan ke katalog live Dongtube (`lib/premium.js`, berdasarkan nama produk dan durasi varian); harga yang ditagih adalah harga jual live saat itu.

Harga & stok instan real-time: harga live berasal dari `GET /api/prem/products` (modal Dongtube + markup, dibulatkan ke atas ke Rp500; CapCut memakai harga tetap Padlet lewat `fixedPrice`), di-cache server hanya 15 detik (`lib/pay2.js`, panggilan bersamaan digabung jadi satu fetch). Halaman produk menampilkan stok segar dari `GET /api/prem/stock/{id}` saat dibuka dan mem-polling `GET /api/live/produk/:id` tiap 20 detik (`views/pages/produk.ejs`). Saat Order ditekan, server mengambil katalog segar tanpa cache lalu mengecek stok segar sekali lagi sebelum saldo dipotong; stok habis ditolak 409 sebelum ada uang yang bergerak. Harga/stok varian instan di `lib/products.js` hanya fallback saat Dongtube tidak terjangkau, bukan sumber kebenaran.
2. Pembeli mengisi nomor WhatsApp lalu menekan Order. Server membuat invoice QRIS lewat `GET /api/v1/invoice?amount=` dan menyimpan pesanan sebagai `awaiting_payment` — belum ada order ke provider di langkah ini.
3. Pembeli scan QRIS dan membayar. Halaman pembayaran memeriksa status invoice (`GET /api/v1/invoice/status?invoice_id=`); begitu lunas, server mengirim order ke `POST /api/prem/order` (klaim atomik supaya satu pembayaran tidak mengirim order ganda).
4. Begitu penyedia mengonfirmasi sukses, akun tampil di halaman pembayaran dan di menu Pesanan. Bila penyedia mengembalikan status gagal, pesanan ditandai gagal dan pembeli diarahkan hubungi admin lewat WhatsApp.
5. Varian tanpa pasangan di katalog live hanya bisa dipesan manual lewat WhatsApp.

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
4. Restart server / redeploy. Tabel `web_prem_orders` dan `web_settings` dibuat otomatis saat boot pertama — tidak ada SQL manual. (Tabel lama era OTP/saldo, kalau masih ada di database, sudah tidak dipakai.)

Pakai URL **Session pooler**, bukan Direct connection: pooler menjaga jumlah koneksi tetap kecil, dan kode ini juga membatasi pool ke 2 koneksi, supaya fungsi serverless Vercel tidak menghabiskan batas koneksi Postgres.

## Deploy ke Vercel

Di Vercel tidak ada layanan tambahan: yang dibundel hanya kode, view, dan berkas statis lewat `includeFiles` di `vercel.json`, sedangkan database tinggal di Supabase, sama seperti VPS. Karena itu tidak ada driver database lokal, file lokal, atau layanan antre yang perlu dipasang di VPS.

Push repo ini ke GitHub, lalu import di dashboard Vercel dengan framework Other. Environment variables yang diisi:

- `DATABASE_URL`, `PAY2_API_KEY`, `SESSION_SECRET`: sama seperti VPS.
- `SITE_NAME`, `STORE_WA`, `DEFAULT_MARKUP_PERCENT`, `MIN_DEPOSIT`: opsional, sama seperti VPS.

`PORT` tidak dipakai di Vercel.

`server.js` diekspor berbentuk function agar sah sebagai entry backend loader Vercel, lalu melayani semua path tanpa konfigurasi routing tambahan. Internal rewrite sengaja tidak dipakai karena mengubah respons redirect 302 menjadi 307, dan 307 membuat browser mengulang POST yang sama sehingga formulir bisa berputar tanpa henti. Views dan gambar ikut masuk bundel fungsi lewat `includeFiles`.

Terakhir, deploy lewat tombol di dashboard atau `vercel --prod`. Dua hal yang beda dari VPS: rate limit memakai memori per instance sehingga batasnya berlaku per proses, bukan global, dan boot gagal non-koneksi dibalas 503 oleh fungsi alih-alih menghentikan proses.

## Database — cara kerja

- Seluruh akses database lewat driver `pg` ke Postgres Supabase (`lib/db.js`, connection string di `DATABASE_URL`). Tidak ada file database lokal.
- Tabel `web_users` (akun, termasuk `balance`), `web_sessions` (sesi login), `web_deposits` (invoice isi saldo), `web_prem_orders` (pesanan, terikat akun lewat `user_id` plus nomor WhatsApp pembeli) dan `web_settings` (markup, penanda instance) dibuat otomatis saat boot pertama. Migrasi dari skema lama juga jalan otomatis dan idempoten.
- Kalau koneksi ke database gagal (jaringan mati, timeout, password salah, database tidak ada), semua permintaan ditolak dengan halaman perawatan 503, termasuk berkas statis. Proses tetap berjalan dan mengulang percobaan saat permintaan masuk, paling cepat tiap 3 detik, sampai ada percobaan koneksi yang berhasil. Setelah itu permintaan berikutnya jalan normal kembali.
- Query yang salah (SQL salah, unique violation) dilempar apa adanya sebagai kesalahan pemakaian, tanpa menandai koneksi sebagai putus.
- Setiap panggilan database berbatas waktu (5 detik koneksi, 8 detik statement). Menggantung tidak pernah dibiarkan berjalan: berujung halaman perawatan yang jujur, bukan fungsi Vercel yang dibunuh sebelum sempat membalas.
- Boot gagal karena SQL salah atau konfigurasi bukan karena koneksi dianggap fatal: di VPS proses langsung berhenti dan disalakan lagi oleh systemd, di Vercel fungsi membalas 503.

## Keamanan produksi

- Panel admin hanya bisa dibuka akun ber-role admin; jadikan akun pemilik admin lewat SQL (`UPDATE web_users SET role='admin' WHERE email='...';`) di Supabase sebelum situs dibuka ke publik.
- Pembuatan order dibatasi rate limit per IP, 10 percobaan tiap 5 menit.
- API key Dongtube tidak pernah disimpan di frontend atau file publik — hanya di environment server.

## Struktur berkas

```text
ciel-store/
├── server.js            rute, akun (login wajib), checkout, QRIS, admin (akun admin), gerbang perawatan, entry VPS dan Vercel
├── lib/
│   ├── db.js            klien Postgres (Supabase), seluruh akses database lewat driver pg
│   ├── pay2.js          klien API Dongtube: invoice QRIS + endpoint premium /api/prem/*
│   ├── premium.js       harga jual (modal + markup), pencocokan varian instan ke katalog live
│   └── products.js      katalog 51 aplikasi premium
├── views/
│   ├── partials/        header, footer, sidebar (navigasi samping), tokens (tema), motion (animasi)
│   └── pages/           landing (beranda), toko, produk, order (saldo), pesanan, cara-order, terms, admin, login, register, profile, deposit
├── public/img/          logo toko
├── public/assets/icon/  ikon aplikasi premium
├── scripts/
│   └── verify-supabase.js  tes end-to-end (pg-mem + stub Dongtube), jalankan: npm test
├── .env.example         template environment
├── vercel.json          routing dan konfigurasi fungsi Vercel
└── package.json
```

## Lisensi

MIT, lihat berkas `LICENSE`.
