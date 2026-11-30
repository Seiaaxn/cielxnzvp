require('dotenv').config();
const express = require('express');
const session = require('express-session');
const crypto = require('crypto');
const path = require('path');
const db = require('./lib/db');
const DbSessionStore = require('./lib/session-store');
const pay2 = require('./lib/pay2');
const { PRODUCTS, CATEGORIES, minPrice, hasInstant, instantStock, byId: productById } = require('./lib/products');
const { loadPremiumCatalog, matchVariant, fetchLiveCatalog, fetchFreshStock, refreshLiveStock, effectivePrice, effectiveStock, loadBulkLive } = require('./lib/premium');

/* Ciel Store — toko aplikasi premium dengan akun pembeli.
   Modelnya login wajib sebelum order, mirip toko di screenshot referensi:
   daftar/masuk -> pilih produk -> pilih paket -> isi nomor WhatsApp ->
   bayar QRIS -> akun tampil otomatis begitu lunas. Tidak ada isi saldo
   atau OTP di mana pun: pesanan terikat akun yang masuk, dan nomor
   WhatsApp yang diisi saat order dipakai sebagai kontak pengiriman akun.
   Panel admin hanya bisa dibuka akun toko yang ber-role admin (sesi login):
   pengguna biasa/member dan pengunjung yang belum masuk tidak bisa masuk. */

const PORT = Number(process.env.PORT || 3002);
const MIN_DEPOSIT = Number(process.env.MIN_DEPOSIT || 10000);
const absUrl = (v) => {
  const s = String(v || '');
  return s.startsWith('/') ? pay2.origin() + s : s;
};

const app = express();

/* Express 4 tidak meneruskan rejection promise dari handler async ke error
   middleware (diam-diam jadi unhandled rejection). Bungkus semua handler agar
   setiap kegagalan proses berakhir di error middleware, bukan hilang senyap. */
function wrapHandler(fn) {
  if (typeof fn !== 'function' || fn.length === 4) return fn;
  const w = function (req, res, next) {
    try {
      const out = fn(req, res, next);
      if (out && typeof out.then === 'function') out.catch(next);
      return out;
    } catch (e) { next(e); }
  };
  Object.defineProperty(w, 'name', { value: fn.name || 'wrapped' });
  return w;
}
for (const m of ['use', 'get', 'post', 'put', 'patch', 'delete', 'all']) {
  const orig = app[m];
  app[m] = function (...args) { return orig.apply(this, args.map(wrapHandler)); };
}

/* Mode perawatan otomatis, tanpa ping dan tanpa timer:
   - Semua data hanya lewat Supabase (Postgres, lib/db.js). Saat koneksi
     gagal, lib/db.js menandai down dan gate di bawah menolak SELURUH
     permintaan (503 perawatan), termasuk halaman publik dan berkas statis,
     sampai ada percobaan koneksi yang berhasil.
   - Pemulihan dicek HANYA saat ada permintaan nyata yang masuk: percobaan
     boot diulang dengan jeda minimal BOOT_RETRY_MS, jadi tidak pernah ada
     trafik tambahan. */
let booted = false;
let booting = null;
let bootRetryAt = 0;
const BOOT_RETRY_MS = 3000;

const downPage = (status) => {
  const title = status === 503 ? 'Layanan sementara berhenti' : 'Terjadi kesalahan';
  const body = status === 503
    ? 'Koneksi ke database gagal, sehingga seluruh proses dihentikan agar tidak ada data yang diproses tanpa tercatat.'
    : 'Permintaan tidak dapat diproses. Muat ulang halaman beberapa saat lagi.';
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Layanan tidak tersedia</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f8fafc;font-family:system-ui,-apple-system,sans-serif;color:#0f172a}.card{background:#fff;border-radius:24px;padding:40px 32px;max-width:420px;text-align:center;box-shadow:0 10px 30px rgba(15,23,42,.08)}h1{font-size:20px;margin:0 0 10px}p{font-size:14px;line-height:1.6;color:#475569;margin:0 0 8px}.code{font-size:12px;color:#94a3b8;margin-top:14px}</style></head><body><div class="card"><h1>${title}</h1><p>${body}</p><p class="code">HTTP ${status}</p></div></body></html>`;
};

const notFoundPage = () => `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Tidak ditemukan</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#000;font-family:system-ui,-apple-system,sans-serif;color:#f4f6fa}.card{text-align:center;padding:32px}h1{font-size:20px;margin:0 0 10px}a{color:#2563eb;font-weight:700}</style></head><body><div class="card"><h1>Halaman tidak ditemukan</h1><p><a href="/">Kembali ke Toko</a></p></div></body></html>`;

/* Seluruh proses boot lewat Supabase (Postgres) dan idempoten, sehingga aman
   dijalankan ulang setiap kali koneksi berhasil kembali. */
async function bootSteps() {
  await db.ensureTables();
  // Probe tulis NYATA (nilai acak dikirim sebagai parameter): kegagalan
  // tulis walau baca masih bisa ikut terdeteksi, supaya tidak ada proses
  // yang jalan tanpa tercatat.
  await db.query(`INSERT INTO web_settings (key,value) VALUES('_db_probe',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [crypto.randomUUID()]);
  await db.query(`DELETE FROM web_settings WHERE key='_db_probe'`);
  // Penanda instance disimpan di database itu sendiri (tanpa berkas lokal),
  // supaya keadaannya identik di VPS maupun Vercel.
  const instanceMarker = await db.getOne(`SELECT value FROM web_settings WHERE key='db_instance_id'`);
  if (!instanceMarker) {
    await db.query(`INSERT INTO web_settings (key,value) VALUES ('db_instance_id',?) ON CONFLICT(key) DO NOTHING`, [crypto.randomUUID()]);
  }
  const commissionSetting = process.env.DEFAULT_COMMISSION || '1500';
  await db.query(`INSERT INTO web_settings (key,value) VALUES ('default_commission',?) ON CONFLICT(key) DO NOTHING`, [String(commissionSetting)]);
  booted = true;
  bootRetryAt = 0;
}

async function ensureBooted() {
  if (booted && !db.isDown()) return;
  if (booting) return booting;
  if (bootRetryAt && Date.now() - bootRetryAt < BOOT_RETRY_MS) {
    const e = new Error('Database belum terhubung, percobaan berikutnya menyusul.');
    e.status = 503;
    e.reason = 'db_down';
    throw e;
  }
  booting = bootSteps()
    .catch((e) => { bootRetryAt = Date.now(); throw e; })
    .finally(() => { booting = null; });
  return booting;
}

app.use(async (req, res, next) => {
  if (booted && !db.isDown()) return next();
  const wasDown = db.isDown();
  try {
    await ensureBooted();
    if (wasDown) console.log('[db] database pulih, mode perawatan diakhiri');
    return next();
  } catch (e) {
    if (db.isDown() || e.reason === 'db_down') {
      res.set('Retry-After', '10');
      const wantsJson = (req.get('Accept') || '').includes('json') || req.path.startsWith('/api/');
      if (wantsJson) return res.status(503).json({ error: 'Database tidak tersedia. Semua proses berhenti sampai database pulih.', reason: 'db_down' });
      return res.status(503).type('html').send(downPage(503));
    }
    // Gagal bukan karena koneksi (SQL salah / konfigurasi): hentikan di VPS,
    // serahkan ke error middleware di serverless. Tanpa fallback.
    console.error(`[db] boot gagal: ${e && e.message}`);
    if (require.main === module) process.exit(1);
    return next(e);
  }
});

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
/* Gambar OG (og:image) disajikan dari file base64 teks, bukan dari file
   JPEG biner: push ke GitHub lewat Muse hanya bisa membawa file teks
   UTF-8, jadi JPEG biner public/img/og.jpg tidak pernah sampai ke repo
   dan og:image 404 di live. Buffer di-decode sekali saat boot dan
   di-cache di memori; rute ini dipasang SEBELUM express.static supaya
   selalu menang, di lokal maupun di Vercel. */
let ogImageBuffer = null;
try {
  const ogB64 = require('fs').readFileSync(path.join(__dirname, 'public', 'img', 'og.jpg.b64'), 'utf8').trim();
  ogImageBuffer = Buffer.from(ogB64, 'base64');
} catch (e) { ogImageBuffer = null; }
app.get('/img/og.jpg', (req, res) => {
  if (!ogImageBuffer || ogImageBuffer.length < 100) return res.status(404).send('Not found');
  res.type('image/jpeg');
  res.set('Cache-Control', 'public, max-age=86400');
  res.send(ogImageBuffer);
});
app.use(express.static(path.join(__dirname, 'public')));
// trust proxy 1: nginx di depan mengirim X-Forwarded-Proto, sehingga cookie
// Secure hanya terpasang pada koneksi HTTPS sungguhan (akses langsung :3002 tetap jalan).
app.set('trust proxy', 1);
app.use(session({
  // Sesi disimpan di tabel web_sessions lewat Supabase (Postgres), supaya
  // setiap proses tercatat dan perilakunya sama di VPS maupun Vercel
  // (serverless: tiap request bisa mendarat di instance berbeda, jadi
  // memori tidak bisa dipakai untuk sesi).
  store: new DbSessionStore(),
  secret: process.env.SESSION_SECRET || 'change_me',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: 'auto', sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 7 },
}));

/* ================= utilitas ================= */
const pct = (v) => Math.max(0, Number(v) || 0);
const digits = (v) => String(v ?? '').trim().replace(/[^0-9]/g, '');
const rp = (n) => `Rp ${(Number(n) || 0).toLocaleString('id-ID')}`;

function fail(status, message, reason) {
  const e = new Error(message);
  e.status = status;
  if (reason) e.reason = reason;
  return e;
}
function sendError(res, e, fallback) {
  res.status(Number(e.status) || 500).json({
    error: e.message || fallback || 'Permintaan gagal.',
    ...(e.reason ? { reason: e.reason } : {}),
  });
}

/* Pembatas percobaan order per IP: bucket waktu di memori, tanpa dependensi
   dan tanpa trafik tambahan. Pengunjung normal tidak terpengaruh; pembuatan
   invoice massal berhenti pada 10 percobaan / 5 menit per IP. */
const attemptBuckets = new Map();
function attemptOk(bucket, max, windowMs) {
  const now = Date.now();
  const list = (attemptBuckets.get(bucket) || []).filter((t) => now - t < windowMs);
  if (attemptBuckets.size > 5000) {
    for (const [k, v] of attemptBuckets) if (!v.length || v.every((t) => now - t >= windowMs)) attemptBuckets.delete(k);
  }
  if (list.length >= max) { attemptBuckets.set(bucket, list); return false; }
  list.push(now);
  attemptBuckets.set(bucket, list);
  return true;
}

app.use((req, res, next) => {
  res.locals.settings = {
    name: process.env.SITE_NAME || 'Ciel Store',
    description: 'Toko aplikasi premium. Isi saldo, tekan Order, akun terkirim otomatis.',
    logoUrl: '',
    wa: String(process.env.STORE_WA || '6285863756942').replace(/[^0-9]/g, '') || '6285863756942',
  };
  res.locals.reqPath = req.path;
  // URL kanonis halaman + gambar OG (absolut, untuk dibagikan ke medsos).
  const base = `${req.protocol}://${req.get('host')}`;
  res.locals.pageUrl = base + req.originalUrl;
  res.locals.ogImage = `${base}/img/og.jpg`;
  next();
});

/* ================= akun (login wajib) =================
   Order hanya untuk pembeli yang masuk: sesi disimpan di web_sessions,
   password di-hash scrypt "salt:hash" (bukan plaintext). Tidak ada isi
   saldo dan tidak ada OTP — pembayaran langsung QRIS per order. */
function hashPassword(p) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(p, salt, 64).toString('hex');
  return `${salt}:${h}`;
}
function verifyPassword(p, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  // Hash tersimpan yang rusak atau bukan hex dianggap salah sandi, bukan
  // menumbangkan proses login dengan exception.
  try {
    const h = crypto.scryptSync(p, salt, 64);
    const w = Buffer.from(hash, 'hex');
    if (w.length !== 64) return false;
    return crypto.timingSafeEqual(h, w);
  } catch (e) { return false; }
}

async function currentUser(req) {
  if (!req.session.userId) return null;
  return db.getOne('SELECT id,name,email,balance,role,markup_percent FROM web_users WHERE id=?', [req.session.userId]);
}

app.use(async (req, res, next) => {
  res.locals.user = await currentUser(req);
  // Admin melihat saldo Dongtube asli (API Key) di sidebar, bukan saldo dompetnya.
  // Di-cache 60 detik di pay2.balance; kunci tidak ada / provider gagal -> null.
  res.locals.dongtubeBalance = null;
  if (res.locals.user && res.locals.user.role === 'admin') {
    try {
      const b = await pay2.balance();
      const v = Number(b && b.balance);
      if (Number.isFinite(v)) res.locals.dongtubeBalance = v;
    } catch (e) {
      res.locals.dongtubeBalance = null;
    }
  }
  next();
});

function requireAuth(req, res, next) {
  if (!res.locals.user) return res.redirect('/login');
  next();
}
function requireAuthJson(req, res, next) {
  if (!res.locals.user) return res.status(401).json({ error: 'Sesi berakhir. Silakan masuk kembali.' });
  next();
}
/* Sesi baru saat login/daftar (anti session fixation): sesi lama dibuang,
   hanya userId yang dibawa ke sesi yang benar-benar baru. */
function newSession(req) {
  return new Promise((resolve, reject) => req.session.regenerate((err) => (err ? reject(err) : resolve())));
}
/* Tujuan aman setelah masuk/daftar: hanya path internal (diawali /,
   bukan //) yang dipakai; sisanya kembali ke beranda. */
function safeNext(v) {
  const s = String(v || '');
  return s.startsWith('/') && !s.startsWith('//') ? s : '/';
}

const LOGIN_ERRORS = {
  'email-atau-password-salah': 'Email atau password salah.',
  'belum-login': 'Silakan masuk terlebih dahulu.',
  'terlalu-banyak': 'Terlalu banyak percobaan masuk. Tunggu beberapa menit lalu coba lagi.',
};
const REGISTER_ERRORS = {
  'semua-field-wajib': 'Semua field wajib diisi.',
  'email-format': 'Format email tidak valid.',
  'email-terpakai': 'Email sudah terdaftar.',
  'username-terpakai': 'Username sudah digunakan.',
  'password-pendek': 'Password minimal 6 karakter.',
  'terlalu-banyak': 'Terlalu banyak percobaan daftar. Tunggu beberapa menit lalu coba lagi.',
};
const PROFILE_ERRORS = {
  'email-format': 'Format email tidak valid.',
  'email-dipakai': 'Email sudah dipakai oleh akun lain.',
  'password-lama': 'Password lama tidak sesuai.',
  'password-pendek': 'Password baru minimal 6 karakter.',
  'password-sama': 'Konfirmasi password baru tidak sama.',
  'gagal': 'Perubahan gagal disimpan. Coba lagi.',
};
const PROFILE_SUCCES = { updated: 'Data akun berhasil diperbarui.', password: 'Password berhasil diganti.' };

/* Panel admin bisa dibuka dengan DUA cara (salah satu cukup):
   1. HTTP Basic Auth dengan ADMIN_USERNAME + ADMIN_PASSWORD dari env
      (dikembalikan 29 Nov 2026 atas permintaan owner) — browser menampilkan
      kotak login username/password saat membuka /admin.
   2. Sesi login akun toko yang ber-role admin:
      UPDATE web_users SET role='admin' WHERE email='...';
   ADMIN_EMAIL tidak dipakai di mana pun: username Basic Auth-nya adalah
   ADMIN_USERNAME (boleh diisi alamat email bila mau). Bila env Basic Auth
   tidak diisi, cara 1 tidak aktif dan hanya cara 2 yang berlaku; username
   atau password kosong tidak pernah diterima. Perbandingan memakai
   timingSafeEqual supaya tidak bocor lewat waktu respons. */
function basicAuthCredentials(req) {
  const h = String(req.headers.authorization || '');
  if (!h.startsWith('Basic ')) return null;
  let decoded = '';
  try { decoded = Buffer.from(h.slice(6), 'base64').toString('utf8'); } catch (e) { return null; }
  const i = decoded.indexOf(':');
  if (i < 0) return null;
  return { username: decoded.slice(0, i), password: decoded.slice(i + 1) };
}
function timingSafeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}
function validBasicAdmin(req) {
  const u = String(process.env.ADMIN_USERNAME || '').trim();
  const p = String(process.env.ADMIN_PASSWORD || '');
  if (!u || !p) return false;
  const c = basicAuthCredentials(req);
  if (!c) return false;
  return timingSafeEqual(c.username, u) && timingSafeEqual(c.password, p);
}
/* Akun admin dari env (ADMIN_USERNAME + ADMIN_PASSWORD) juga bisa masuk
   lewat form /login biasa, bukan hanya Basic Auth /admin. Baris akunnya
   dibuat otomatis di web_users saat pertama kali dipakai, ber-role admin,
   dengan password acak yang tidak bisa dipakai masuk — yang berlaku hanya
   kredensial env. Bila email/username itu sudah dipakai akun biasa, akun
   tersebut TIDAK dinaikkan jadi admin; login env lalu gagal seperti biasa. */
function envAdminIdentity() {
  const u = String(process.env.ADMIN_USERNAME || '').trim();
  const p = String(process.env.ADMIN_PASSWORD || '');
  if (!u || !p) return null;
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(u) ? u.toLowerCase() : u.toLowerCase() + '@admin.local';
  return { username: u.toLowerCase(), password: p, name: u, email };
}
async function loginAsEnvAdmin(login, password) {
  const ident = envAdminIdentity();
  if (!ident) return null;
  if (!timingSafeEqual(login, ident.username) || !timingSafeEqual(password, ident.password)) return null;
  let row = await db.getOne('SELECT * FROM web_users WHERE email=? LIMIT 1', [ident.email]);
  if (row) {
    if (row.role !== 'admin') return null;
    return row;
  }
  try {
    const r = await db.query(
      'INSERT INTO web_users (name,email,password,role) VALUES (?,?,?,?) RETURNING id',
      [ident.name, ident.email, hashPassword(crypto.randomBytes(32).toString('hex')), 'admin']);
    return await db.getOne('SELECT * FROM web_users WHERE id=?', [r.lastInsertRowid]);
  } catch (e) {
    if (/unique/i.test(String(e && e.message))) return null;
    throw e;
  }
}
function requireAdmin(req, res, next) {
  // Panel admin tidak ditautkan di mana pun dan tidak boleh terindeks mesin
  // pencari: hanya akun admin yang bisa masuk.
  res.set('X-Robots-Tag', 'noindex, nofollow');
  if (validBasicAdmin(req)) return next();
  const u = res.locals.user;
  if (u && u.role === 'admin') return next();
  if (u) {
    return res.status(403).render('pages/forbidden');
  }
  res.set('WWW-Authenticate', 'Basic realm="Ciel Store Admin"');
  return res.status(401).send('Perlu login admin.');
}

async function getCommission() {
  const row = await db.getOne("SELECT value FROM web_settings WHERE key='default_commission'");
  const v = row ? Number(row.value) : 1500;
  return Number.isFinite(v) && v >= 0 ? v : 1500;
}

/* Tambah saldo ke akun (dipakai dua arah yang sama: kredit deposit yang
   lunas, dan pengembalian penuh bila provider gagal setelah saldo
   terpotong). Satu UPDATE tanpa syarat saldo, jadi tidak pernah gagal
   karena saldo kurang. */
async function creditBalance(userId, amount) {
  await db.query('UPDATE web_users SET balance=balance+? WHERE id=?', [Number(amount) || 0, userId]);
}

/* ================= pesanan =================
   Status: processing (saldo terpotong, order premium dikirim ke provider)
   -> success (akun tampil) / failed (provider gagal setelah saldo
   terpotong — saldo kembali penuh otomatis). Pesanan selalu terikat akun
   pembeli (user_id); kolom buyer_wa dipertahankan kosong untuk
   kompatibilitas baris lama. */
/* Status pesanan yang masih berjalan dan harus terus dipantau ke provider.
   Docs Dongtube (dongtube.us.ci/docs, "Dongtube Premium"): pesanan baru
   berstatus submitting / submission_unknown / pending, BUKAN 'processing'
   ('processing' hanya status internal lama yang dipakai saat insert).
   Bila hanya 'processing' yang dipantau, pesanan live yang berstatus
   pending tidak pernah dicek lagi dan akunnya tidak pernah tampil. */
const PREM_PROCESSING = ['processing', 'submitting', 'submission_unknown', 'pending'];
const waUrl = (wa, text) => `https://wa.me/${wa}?text=${encodeURIComponent(text)}`;

function premOrderShape(row) {
  let accounts = [];
  try {
    const parsed = row.account_json ? JSON.parse(row.account_json) : null;
    if (Array.isArray(parsed)) accounts = parsed;
  } catch (e) { accounts = []; }
  return {
    id: String(row.id),
    status: row.status,
    product_name: row.product_name || '',
    variant_label: row.variant_label || '',
    buyer_wa: row.buyer_wa || '',
    charged: Number(row.charged_price) || 0,
    cost: Number(row.cost_price) || 0,
    profit: Number(row.profit) || 0,
    refunded: Boolean(row.refunded),
    accounts,
    invoice_id: row.invoice_id || null,
    qris_image: row.qris_image || null,
    invoice_expired_at: row.invoice_expired_at ? new Date(Number(row.invoice_expired_at) * 1000).toISOString() : null,
    createdAt: new Date((row.created_at || 0) * 1000),
  };
}

/* Akun hanya diteruskan apa adanya saat order sukses (email, password,
   dan cara login bila ada); tidak ada akun yang dibuat atau ditebak lokal. */
function premAccountsFrom(order) {
  const raw = (order && order.accounts) || [];
  if (!Array.isArray(raw)) return [];
  return raw.map((a) => {
    if (typeof a === 'string') return { raw: a };
    if (!a || typeof a !== 'object') return { raw: String(a) };
    const out = { ...a };
    if (!out.cara_login) out.cara_login = a.cara_login || a.login_instructions || a.instructions || a.note || null;
    return out;
  });
}

function mapPremError(e) {
  if (e.status === 429) return fail(429, e.message || 'Terlalu banyak permintaan, tunggu sebentar.', 'rate_limited');
  return fail(Number(e.status) || 500, e.message || 'Pesanan premium tidak dapat dibuat saat ini.', e.reason || null);
}

/* Buat pesanan (HANYA lewat saldo, seperti alur OTP dulu): cocokkan varian
   instan ke katalog live, potong saldo secara atomik, lalu kirim order
   premium ke provider SEKARANG karena pembayarannya sudah pasti. Provider
   gagal = saldo kembali penuh + pesanan 'failed'. Tidak ada nomor WhatsApp
   pembeli lagi — pesanan terikat akun yang masuk. */
async function placeOrder(rawInput, userId) {
  const input = rawInput || {};
  const product = productById(String(input.product_id || '').trim());
  if (!product) throw fail(404, 'Produk tidak ditemukan.');
  const variantIndex = Math.floor(Number(input.variant_index));
  const variant = product.variants[variantIndex];
  if (!variant) throw fail(404, 'Varian tidak ditemukan.');
  const wa = ''; // tidak ada lagi nomor WhatsApp pembeli — pesanan terikat akun
  const storeWa = String(process.env.STORE_WA || '6285863756942').replace(/[^0-9]/g, '') || '6285863756942';
  const manualText = `mau order aplikasi ${product.name.toLowerCase()} ${variant.label.toLowerCase()} ciel`;

  const commission = await getCommission();
  let live;
  try {
    /* Order WAJIB pakai katalog segar (fresh: true, lewati cache 15 detik):
       harga yang ditagih dan stok yang dicek harus harga/stok saat tombol
       Order ditekan, bukan snapshot saat halaman produk dibuka. */
    live = await fetchLiveCatalog({ fresh: true });
  } catch (e) {
    throw fail(503, 'Katalog premium sedang tidak tersedia. Coba lagi sebentar lagi.', 'provider_down');
  }
  const match = matchVariant(product, variantIndex, live, commission);
  if (!match) {
    // Tidak ada di katalog Dongtube = produk manual (Padlet), bukan instan.
    return { manual: true, error: 'Produk ini tidak tersedia untuk pengiriman instan. Order manual via WhatsApp.', whatsapp: storeWa, wa_url: waUrl(storeWa, manualText) };
  }
  if (!match.available) throw fail(409, 'Stok produk ini sedang habis.', 'out_of_stock');
  /* Cek stok segar SEKALI LAGI sesaat sebelum saldo dipotong (docs:
     GET /api/prem/stock/{id} segar tiap permintaan, tanpa cache katalog).
     Stok katalog bisa kedaluwarsa dalam hitungan detik bila orang lain
     baru saja membeli varian yang sama. Bila stok segar 0 -> tolak
     sebelum ada uang yang bergerak. Bila endpoint stoknya sendiri tidak
     terjangkau (null), lanjut dengan stok katalog: order ke provider
     tetap jadi penentu akhir, dan bila gagal saldo kembali penuh. */
  const freshStock = await fetchFreshStock(match.dongtubeId);
  if (freshStock !== null) {
    if (freshStock <= 0) throw fail(409, 'Stok produk ini baru saja habis.', 'out_of_stock');
    match.liveStock = freshStock;
    match.available = true;
    match.stockSource = 'fresh';
  }

  const charged = match.livePrice;
  const cost = match.cost;
  /* Bayar pakai saldo: potong atomik dulu (gagal bila saldo kurang),
     simpan pesanan sebagai 'processing', lalu kirim order premium
     SEKARANG karena pembayarannya sudah pasti. Provider gagal =
     saldo kembali penuh + pesanan 'failed'; tidak ada uang yang
     menggantung. */
  const debit = await db.query('UPDATE web_users SET balance=balance-? WHERE id=? AND balance>=?', [charged, userId, charged]);
  if (!debit.changes) throw fail(402, 'Saldo tidak cukup. Silakan isi saldo terlebih dahulu.', 'insufficient_balance');
  const r = await db.query(
    `INSERT INTO web_prem_orders (user_id,buyer_wa,dongtube_product_id,product_id,product_name,variant_label,account_json,status,cost_price,charged_price,profit,refunded,invoice_id,qris_image,invoice_expired_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
    [userId, wa, match.dongtubeId, product.id, product.name, variant.label, null, 'processing', cost, charged, charged - cost, 0, null, null, null]
  );
  let row = await db.getOne('SELECT * FROM web_prem_orders WHERE id=?', [r.lastInsertRowid]);
  let data;
  try {
    data = await pay2.premOrder({ product_id: row.dongtube_product_id, qty: 1 });
  } catch (e) {
    console.error(`[order] premOrder (saldo) gagal untuk pesanan #${row.id}: ${e && e.message}`);
    await creditBalance(userId, charged);
    await db.query(`UPDATE web_prem_orders SET status='failed',refunded=1,updated_at=(extract(epoch from now()))::bigint WHERE id=?`, [row.id]);
    row.status = 'failed';
    row.refunded = 1;
    return { success: true, order: premOrderShape(row), payment_method: 'saldo', refunded: true };
  }
  if (data.duplicate) {
    // Idempotensi Dongtube: order identik dalam 90 detik mengembalikan
    // order yang sama tanpa menagih dua kali — kembalikan saldo.
    const dongtubeId = String((data.order && (data.order._id || data.order.id || data.order.order_id)) || '');
    const existing = dongtubeId
      ? await db.getOne('SELECT * FROM web_prem_orders WHERE dongtube_order_id=?', [dongtubeId])
      : null;
    await creditBalance(userId, charged);
    if (existing && existing.id !== row.id) return { success: true, duplicate: true, order: premOrderShape(existing), payment_method: 'saldo', refunded: true };
    if (!existing) throw fail(409, 'Permintaan sama baru saja dibuat. Tunggu sebentar lalu coba lagi.', 'duplicate');
  }
  const order = (data && data.order) || data || {};
  const status = String(order.status || 'processing');
  const dongtubeOrderId = String(order._id || order.id || order.order_id || '');
  const updates = { status };
  if (dongtubeOrderId) updates.dongtube_order_id = dongtubeOrderId;
  if (status === 'success') {
    const accounts = premAccountsFrom(order);
    if (accounts.length) updates.account_json = JSON.stringify(accounts);
  }
  const keys = Object.keys(updates);
  await db.query(`UPDATE web_prem_orders SET ${keys.map((k) => `${k}=?`).join(',')},updated_at=(extract(epoch from now()))::bigint WHERE id=?`,
    [...keys.map((k) => updates[k]), row.id]);
  Object.assign(row, updates);
  if (status === 'failed') {
    await creditBalance(userId, charged);
    await db.query(`UPDATE web_prem_orders SET refunded=1 WHERE id=?`, [row.id]);
    row.refunded = 1;
    return { success: true, order: premOrderShape(row), payment_method: 'saldo', refunded: true };
  }
  return { success: true, order: premOrderShape(row), payment_method: 'saldo' };

}

/* Sinkronkan satu pesanan yang masih diproses ke status provider:
   sukses -> simpan akun; gagal -> tandai gagal (saldo sudah dikembalikan
   penuh saat placeOrder mendeteksi kegagalan provider). */
async function refreshPremOrder(row) {
  if (!PREM_PROCESSING.includes(row.status) || !row.dongtube_order_id) return row;
  let data;
  try {
    data = await pay2.premStatus(row.dongtube_order_id);
  } catch (e) {
    return row; // provider tidak terjangkau: biarkan status tersimpan apa adanya
  }
  const order = (data && data.order) || data || {};
  const status = String(order.status || row.status);
  if (status === row.status) return row;
  const updates = { status };
  if (status === 'success') {
    const accounts = premAccountsFrom(order);
    if (accounts.length) updates.account_json = JSON.stringify(accounts);
  }
  const keys = Object.keys(updates);
  await db.query(`UPDATE web_prem_orders SET ${keys.map((k) => `${k}=?`).join(',')},updated_at=(extract(epoch from now()))::bigint WHERE id=?`,
    [...keys.map((k) => updates[k]), row.id]);
  Object.assign(row, updates);
  return row;
}

/* Satu endpoint status untuk halaman pesanan: pesanan yang masih
   'processing' disinkronkan ke status provider (sukses -> simpan akun),
   lalu kembalikan bentuk pesanan terbaru. Tidak ada lagi invoice QRIS
   per order — semua pesanan sudah lunas via saldo saat dibuat. */
async function advanceOrder(row) {
  if (PREM_PROCESSING.includes(row.status)) return refreshPremOrder(row);
  return row;
}

/* ================= halaman ================= */
app.get('/', async (req, res) => {
  const commission = await getCommission();
  const { products, liveAvailable } = await loadPremiumCatalog(commission, await getPriceOverrides());
  const POPULAR_IDS = ['netflix', 'spotify', 'capcut', 'canva'];
  const popular = POPULAR_IDS.map((id) => products.find((p) => p.id === id)).filter(Boolean);
  for (const p of products) {
    if (popular.length >= 4) break;
    if (!popular.includes(p)) popular.push(p);
  }
  const minAll = products.length ? Math.min(...products.map((p) => minPrice(p))) : 0;
  res.render('pages/landing', {
    title: '',
    popular,
    minPrice,
    hasInstant,
    minAll,
    totalProducts: products.length,
    instantCount: products.filter((p) => hasInstant(p)).length,
    liveAvailable,
  });
});
app.get('/toko', async (req, res) => {
  const commission = await getCommission();
  const { products, liveAvailable } = await loadPremiumCatalog(commission, await getPriceOverrides());
  res.render('pages/toko', {
    title: 'Toko',
    products,
    categories: CATEGORIES,
    liveAvailable,
    minPrice,
    hasInstant,
    instantStock,
    minAll: products.length ? Math.min(...products.map((p) => minPrice(p))) : 0,
  });
});
app.get('/terms', (req, res) => res.render('pages/terms', { title: 'Syarat & Ketentuan', hideBottomNav: true }));
app.get('/cara-order', (req, res) => res.render('pages/cara-order', { title: 'Cara Order', hideBottomNav: true }));
// Pintasan ke WhatsApp admin: dipakai tombol "Hubungi Admin" di banner toko dll.
app.get('/hubungi-admin', (req, res) => {
  const wa = String((res.locals.settings && res.locals.settings.wa) || '').replace(/\D/g, '');
  if (!wa) return res.redirect('/cara-order');
  res.redirect(waUrl(wa, 'Halo Admin, saya mau tanya / ada kendala dengan pesanan saya.'));
});

app.get('/produk/:id', async (req, res) => {
  const product = productById(req.params.id);
  if (!product) return res.redirect('/toko');
  const commission = await getCommission();
  const { products, liveAvailable } = await loadPremiumCatalog(commission, await getPriceOverrides());
  const live = products.find((p) => p.id === product.id) || product;
  /* Halaman detail produk: timpa stok katalog dengan stok segar per varian
     (GET /api/prem/stock/{id}) supaya angka "Stok" yang pertama kali
     tampil sudah segar, bukan stok katalog 15 detik lalu. / dan /toko
     sengaja tidak memakai ini (49 produk = terlalu banyak panggilan). */
  await refreshLiveStock([live]);
  res.render('pages/produk', {
    title: product.name,
    product: live,
    liveAvailable,
  });
});

/* Harga & stok live satu produk untuk polling halaman produk (produk.ejs
   memanggil ini tiap 20 detik saat halaman terbuka). Publik dan tanpa
   API key: yang dikembalikan hanya harga jual + stok, bukan modal atau
   kunci. Harga diambil dari katalog segar (fresh: true, lewati cache
   15 detik), stok ditimpa angka segar dari GET /api/prem/stock/{id}
   per varian instan. Bila Dongtube tidak terjangkau -> 503 dengan
   liveAvailable false, halaman tetap memakai angka terakhir yang tampil. */
app.get('/api/live/produk/:id', async (req, res) => {
  const product = productById(req.params.id);
  if (!product) return res.status(404).json({ success: false, error: 'Produk tidak ditemukan.' });
  const commission = await getCommission();
  let catalog;
  try {
    catalog = await loadPremiumCatalog(commission, await getPriceOverrides(), { fresh: true });
  } catch (e) {
    return res.status(503).json({ success: false, error: 'Katalog premium sedang tidak tersedia.', liveAvailable: false });
  }
  const live = catalog.products.find((p) => p.id === product.id) || product;
  await refreshLiveStock([live]);
  res.json({
    success: true,
    product_id: live.id,
    liveAvailable: catalog.liveAvailable,
    fetchedAt: catalog.fetchedAt,
    variants: live.variants.map((v, i) => ({
      index: i,
      label: v.label,
      price: effectivePrice(v),
      stock: v.instant ? effectiveStock(v) : null,
      instant: Boolean(v.instant),
      available: v.instant ? Boolean(v.match && v.match.available) : true,
      providerDesc: v.match ? (v.match.liveDescription || '') : '',
      manual: !v.instant || (catalog.liveAvailable && !v.match),
      priceSource: v.match ? v.match.priceSource : 'catalog',
      stockSource: v.match ? v.match.stockSource : null,
    })),
  });
});

/* Harga & stok live SEMUA produk untuk polling halaman toko (toko.ejs
   memanggil ini tiap 30 detik). Satu panggilan menggantikan 49 panggilan
   /api/live/produk/:id: katalog segar + stok segar /stock per varian
   instan, diringkas per produk jadi harga mulai + total stok instan.
   Hasilnya di-cache 20 detik di server (loadBulkLive) supaya semua
   pengunjung berbagi satu putaran ke Dongtube. Bila Dongtube tidak
   terjangkau -> 503, halaman tetap memakai angka terakhir yang tampil. */
app.get('/api/live/toko', async (req, res) => {
  let bulk;
  try {
    bulk = await loadBulkLive(await getCommission(), await getPriceOverrides());
  } catch (e) {
    return res.status(503).json({ success: false, error: 'Katalog premium sedang tidak tersedia.', liveAvailable: false });
  }
  res.json({
    success: true,
    liveAvailable: bulk.liveAvailable,
    fetchedAt: bulk.fetchedAt,
    products: bulk.products.map((p) => ({
      id: p.id,
      minPrice: minPrice(p),
      instantStock: instantStock(p),
      hasInstant: hasInstant(p),
    })),
  });
});

/* ================= akun ================= */
app.get('/login', (req, res) => res.render('pages/login', { error: LOGIN_ERRORS[req.query.err] || '', success: req.query.ok || '', next: safeNext(req.query.next), hideBottomNav: true }));
app.get('/register', (req, res) => res.render('pages/register', { error: REGISTER_ERRORS[req.query.err] || '', next: safeNext(req.query.next), hideBottomNav: true }));

app.post('/register', async (req, res) => {
  if (!attemptOk('register:' + req.ip, 10, 5 * 60 * 1000)) return res.redirect('/register?err=terlalu-banyak');
  const name = String(req.body.username || req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!name || !email || !password) return res.redirect('/register?err=semua-field-wajib');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.redirect('/register?err=email-format');
  if (password.length < 6) return res.redirect('/register?err=password-pendek');
  const dupeEmail = await db.getOne('SELECT id FROM web_users WHERE email=?', [email]);
  if (dupeEmail) return res.redirect('/register?err=email-terpakai');
  const dupeName = await db.getOne('SELECT id FROM web_users WHERE LOWER(name)=?', [name.toLowerCase()]);
  if (dupeName) return res.redirect('/register?err=username-terpakai');
  try {
    const r = await db.query('INSERT INTO web_users (name,email,password) VALUES (?,?,?) RETURNING id', [name, email, hashPassword(password)]);
    await newSession(req);
    req.session.userId = r.lastInsertRowid;
    res.redirect(safeNext(req.body.next));
  } catch (e) {
    if (/unique/i.test(String(e && e.message))) return res.redirect('/register?err=email-terpakai');
    throw e; // kegagalan database harus menggagalkan proses, bukan jadi pesan email terpakai
  }
});

app.post('/check-availability', async (req, res) => {
  const type = String(req.body.type || '');
  const value = String(req.body.value || '').trim();
  if (type === 'username') {
    if (!/^[a-z0-9]{4,15}$/.test(value.toLowerCase())) return res.json({ available: false, message: 'Username 4-15 karakter, huruf kecil dan angka saja, tidak valid' });
    const taken = await db.getOne('SELECT id FROM web_users WHERE LOWER(name)=?', [value.toLowerCase()]);
    return res.json(taken ? { available: false, message: 'Username sudah digunakan' } : { available: true, message: 'Username tersedia' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return res.json({ available: false, message: 'Format email tidak valid' });
  const taken = await db.getOne('SELECT id FROM web_users WHERE email=?', [value.toLowerCase()]);
  return res.json(taken ? { available: false, message: 'Email sudah terdaftar' } : { available: true, message: 'Email tersedia' });
});

app.post('/login', async (req, res) => {
  if (!attemptOk('login:' + req.ip, 20, 5 * 60 * 1000)) return res.redirect('/login?err=terlalu-banyak');
  const login = String(req.body.login || req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!login || !password) return res.redirect('/login?err=email-atau-password-salah');
  // Admin dari env (ADMIN_USERNAME + ADMIN_PASSWORD) masuk lewat /login biasa.
  const envAdmin = await loginAsEnvAdmin(login, password);
  if (envAdmin) {
    await newSession(req);
    req.session.userId = envAdmin.id;
    return res.redirect(safeNext(req.body.next));
  }
  const user = await db.getOne('SELECT * FROM web_users WHERE email=? OR LOWER(name)=? LIMIT 1', [login, login]);
  if (!user || !verifyPassword(password, user.password)) return res.redirect('/login?err=email-atau-password-salah');
  await newSession(req);
  req.session.userId = user.id;
  res.redirect(safeNext(req.body.next));
});
app.get('/logout', (req, res) => req.session.destroy(() => res.redirect('/')));

app.get('/profile', requireAuth, (req, res) => res.render('pages/profile', {
  error: PROFILE_ERRORS[req.query.err] || '',
  success: PROFILE_SUCCES[req.query.ok] || '',
}));

app.post('/profile', requireAuth, async (req, res) => {
  const id = res.locals.user.id;
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.redirect('/profile?err=email-format');
  try {
    const dupe = await db.getOne('SELECT id FROM web_users WHERE email=? AND id<>?', [email, id]);
    if (dupe) return res.redirect('/profile?err=email-dipakai');
    await db.query('UPDATE web_users SET email=? WHERE id=?', [email, id]);
    return res.redirect('/profile?ok=updated');
  } catch (e) {
    if (/unique/i.test(String(e && e.message))) return res.redirect('/profile?err=email-dipakai');
    throw e;
  }
});

app.post('/profile/password', requireAuth, async (req, res) => {
  const id = res.locals.user.id;
  const current = String(req.body.currentPassword || '');
  const next = String(req.body.newPassword || '');
  const confirm = String(req.body.confirmPassword || '');
  const row = await db.getOne('SELECT password FROM web_users WHERE id=?', [id]);
  if (!row || !verifyPassword(current, row.password)) return res.redirect('/profile?err=password-lama');
  if (next.length < 6) return res.redirect('/profile?err=password-pendek');
  if (next !== confirm) return res.redirect('/profile?err=password-sama');
  await db.query('UPDATE web_users SET password=? WHERE id=?', [hashPassword(next), id]);
  return res.redirect('/profile?ok=password');
});

/* ================= isi saldo =================
   Saldo = cara bayar kedua. Pembeli buat invoice QRIS (minimal
   MIN_DEPOSIT), bayar, lalu saldo masuk ke akun begitu invoice
   terkonfirmasi lunas. Kredit saldo hanya sekali per invoice: UPDATE
   ... WHERE status='pending' memastikan polling ganda tidak
   menggandakan saldo. */
function depositView(r) {
  return {
    _id: r.reference,
    type: 'deposit',
    amount: Number(r.amount) || 0,
    fee: Number(r.fee) || 0,
    total: Number(r.total) || 0,
    method: 'qris',
    status: r.status,
    qris_image: absUrl(r.qris_image),
    createdAt: new Date((r.created_at || 0) * 1000),
    expiredAt: r.expired_at ? new Date(r.expired_at * 1000) : null,
    completedAt: r.paid_at ? new Date(r.paid_at * 1000) : null,
  };
}

app.get('/deposit', requireAuth, async (req, res) => {
  const u = res.locals.user;
  const rows = await db.getAll('SELECT * FROM web_deposits WHERE user_id=? ORDER BY id DESC LIMIT 50', [u.id]);
  res.render('pages/deposit', {
    title: 'Isi Saldo',
    balance: Number(u.balance) || 0,
    invoices: rows.map(depositView),
    minDeposit: MIN_DEPOSIT,
    error: req.query.err ? 'Nominal isi saldo tidak valid.' : '',
  });
});

app.post('/invoice/create', requireAuthJson, async (req, res) => {
  try {
    const u = res.locals.user;
    const amount = Math.floor(Number(String(req.body.amount ?? '').replace(/[^0-9]/g, '')));
    if (!amount || amount < MIN_DEPOSIT) throw fail(400, `Nominal minimal ${rp(MIN_DEPOSIT)}.`);
    const inv = await pay2.invoiceCreate(amount);
    const reference = String(inv.invoice_id || inv.reference || '');
    if (!reference) throw fail(502, 'Invoice tidak dapat dibuat saat ini.');
    await db.query(
      `INSERT INTO web_deposits (user_id,reference,amount,fee,total,qris_image,created_at,expired_at) VALUES (?,?,?,?,?,?,?,?)`,
      [
        u.id,
        reference,
        Number(inv.amount) || amount,
        Number(inv.fee) || 0,
        Number(inv.total) || amount,
        String(inv.qris_image || ''),
        Math.floor(Date.now() / 1000),
        inv.expired_at ? Math.floor(new Date(inv.expired_at).getTime() / 1000) : null,
      ]
    );
    res.json({
      reference,
      amount: Number(inv.amount) || amount,
      fee: Number(inv.fee) || 0,
      total: Number(inv.total) || amount,
      method: 'qris',
      qris_image: absUrl(inv.qris_image),
      createdAt: new Date().toISOString(),
      expiredAt: inv.expired_at || null,
      status: 'pending',
    });
  } catch (e) {
    sendError(res, e, 'Invoice tidak dapat dibuat.');
  }
});

app.get('/api/invoice/:id', requireAuthJson, async (req, res) => {
  try {
    const u = res.locals.user;
    const row = await db.getOne('SELECT * FROM web_deposits WHERE reference=? AND user_id=?', [String(req.params.id), u.id]);
    if (!row) throw fail(404, 'Invoice tidak ditemukan.');
    let status = row.status;
    if (status === 'pending') {
      const data = await pay2.invoiceStatus(row.reference);
      status = String(data.status || 'pending');
      if (status === 'paid' || status === 'success') {
        const r = await db.query(`UPDATE web_deposits SET status='paid',paid_at=(extract(epoch from now()))::bigint WHERE id=? AND status='pending'`, [row.id]);
        if (r.changes) await creditBalance(u.id, Number(row.amount) || 0);
        status = 'paid';
      } else if (status !== 'pending') {
        await db.query(`UPDATE web_deposits SET status=? WHERE id=? AND status='pending'`, [status, row.id]);
      }
    }
    res.json({ ...depositView(row), reference: row.reference, status });
  } catch (e) {
    sendError(res, e, 'Invoice tidak dapat diperiksa.');
  }
});

/* ================= checkout (wajib login) ================= */
app.post('/order', requireAuthJson, async (req, res) => {
  try {
    if (!attemptOk('order:' + req.ip, 10, 5 * 60 * 1000)) throw fail(429, 'Terlalu banyak percobaan order. Tunggu beberapa menit lalu coba lagi.', 'rate_limited');
    const out = await placeOrder(req.body || {}, res.locals.user.id);
    if (out.manual) return res.status(404).json({ error: out.error, whatsapp: out.whatsapp, wa_url: out.wa_url });
    res.json(out);
  } catch (e) {
    sendError(res, e, 'Pesanan tidak dapat dibuat.');
  }
});

app.get('/order/:id', requireAuth, async (req, res) => {
  const row = await db.getOne('SELECT * FROM web_prem_orders WHERE id=? AND user_id=?', [Number(req.params.id) || 0, res.locals.user.id]);
  if (!row) return res.status(404).type('html').send(notFoundPage());
  if (PREM_PROCESSING.includes(row.status)) await advanceOrder(row);
  res.render('pages/order', {
    title: 'Pembayaran',
    hideBottomNav: true,
    order: premOrderShape(row),
  });
});

app.get('/order/:id/status', requireAuthJson, async (req, res) => {
  try {
    const row = await db.getOne('SELECT * FROM web_prem_orders WHERE id=? AND user_id=?', [Number(req.params.id) || 0, res.locals.user.id]);
    if (!row) throw fail(404, 'Pesanan tidak ditemukan.');
    await advanceOrder(row);
    res.json({ success: true, order: premOrderShape(row) });
  } catch (e) {
    sendError(res, e, 'Status pesanan gagal diperiksa.');
  }
});

/* Riwayat pesanan akun yang sedang masuk. */
app.get('/pesanan', requireAuth, async (req, res) => {
  const rows = await db.getAll('SELECT * FROM web_prem_orders WHERE user_id=? ORDER BY id DESC LIMIT 50', [res.locals.user.id]);
  res.render('pages/pesanan', {
    title: 'Pesanan',
    orders: rows.map(premOrderShape),
  });
});


/* Override harga varian manual dari panel admin. Bentuk:
   { product_id: { [variantIndex]: price } }. Varian instan tidak pernah
   punya override — harga jualnya selalu dari modal Dongtube + komisi. */
async function getPriceOverrides() {
  const rows = await db.getAll('SELECT product_id, variant_index, price FROM web_price_overrides');
  const map = {};
  for (const r of rows) {
    if (!map[r.product_id]) map[r.product_id] = {};
    map[r.product_id][r.variant_index] = Number(r.price);
  }
  return map;
}

/* ================= admin ================= */
app.get('/admin', requireAdmin, async (req, res) => {
  const setting = await db.getOne("SELECT value FROM web_settings WHERE key='default_commission'");
  // Ringkasan keuntungan: profit = harga jual - harga modal provider.
  const stat = await db.getOne(`SELECT COUNT(*) AS orders,
      COALESCE(SUM(charged_price),0) AS revenue,
      COALESCE(SUM(cost_price),0) AS cost,
      COALESCE(SUM(CASE WHEN refunded=0 THEN profit ELSE 0 END),0) AS profit,
      COALESCE(SUM(CASE WHEN refunded=1 THEN charged_price ELSE 0 END),0) AS refunded
    FROM web_prem_orders`);
  const statMonth = await db.getOne(`SELECT COUNT(*) AS orders,
      COALESCE(SUM(CASE WHEN refunded=0 THEN profit ELSE 0 END),0) AS profit
    FROM web_prem_orders WHERE created_at >= (extract(epoch from date_trunc('month', now())))::bigint`);
  const statusStat = await db.getAll(`SELECT status, COUNT(*) AS n,
      COALESCE(SUM(CASE WHEN refunded=0 THEN profit ELSE 0 END),0) AS profit
    FROM web_prem_orders GROUP BY status ORDER BY n DESC`);
  const premOrders = await db.getAll('SELECT * FROM web_prem_orders ORDER BY id DESC LIMIT 50');
  // Saldo Dongtube asli dari API Key (bukan angka demo): kunci tidak ada atau
  // provider gagal -> null, halaman tetap tampil dengan "Tidak tersedia".
  let dongtubeBalance = null;
  try {
    const b = await pay2.balance();
    const v = Number(b && b.balance);
    if (Number.isFinite(v)) dongtubeBalance = v;
  } catch (e) {
    dongtubeBalance = null;
  }
  res.render('pages/admin', {
    title: 'Admin',
    stat,
    statMonth,
    statusStat,
    premOrders: premOrders.map(premOrderShape),
    commission: setting ? setting.value : '1500',
    dongtubeBalance,
    PRODUCTS,
    priceOverrides: await getPriceOverrides(),
    priceErr: req.query.priceerr === '1',
  });
});

app.post('/admin/price', requireAdmin, async (req, res) => {
  try {
    const pid = String(req.body.product_id || '').trim();
    const idx = Math.floor(Number(req.body.variant_index));
    const product = productById(pid);
    const variant = product && product.variants[idx];
    // Hanya varian manual yang boleh diubah — harga instan tetap dari
    // modal Dongtube + komisi agar manual dan instan tidak tercampur.
    if (!product || !variant || variant.instant) throw fail(400, 'Varian tidak valid atau bukan varian manual.');
    const price = Math.floor(Number(req.body.price));
    if (!Number.isFinite(price) || price < 0 || price > 100000000) throw fail(400, 'Harga tidak valid.');
    if (price === 0 || String(req.body.price).trim() === '') {
      // Kosongkan = hapus override, kembali ke harga katalog di lib/products.js.
      await db.query('DELETE FROM web_price_overrides WHERE product_id=? AND variant_index=?', [pid, idx]);
    } else {
      await db.query(`INSERT INTO web_price_overrides (product_id,variant_index,price,updated_at)
        VALUES (?,?,?,(extract(epoch from now()))::bigint)
        ON CONFLICT (product_id,variant_index) DO UPDATE SET price=excluded.price, updated_at=excluded.updated_at`, [pid, idx, price]);
    }
    res.redirect('/admin#harga-manual');
  } catch (e) {
    console.error(`[admin] ubah harga manual gagal: ${e && e.message}`);
    res.redirect('/admin?priceerr=1#harga-manual');
  }
});

app.post('/admin/commission', requireAdmin, async (req, res) => {
  // Rupiah saja, dijepit 0-100000 (0 = tanpa komisi, 100000 = +Rp100.000):
  // nilai liar dari form tidak boleh masuk ke DB.
  const v = String(Math.min(100000, Math.max(0, Math.floor(Number(req.body.commission) || 0))));
  await db.query(`INSERT INTO web_settings (key,value) VALUES ('default_commission',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [v]);
  res.redirect('/admin');
});

app.use((req, res) => res.status(404).type('html').send(notFoundPage()));

/* Error middleware global: kegagalan apa pun, termasuk koneksi database,
   berakhir di sini dengan status jujur, bukan halaman yang seolah sukses. */
app.use((err, req, res, next) => {
  const status = Number(err.status) || (err.reason === 'db_down' ? 503 : 500);
  console.error(`[error] ${new Date().toISOString()} ${req.method} ${req.originalUrl} -> ${status} ${err.message}`);
  if (res.headersSent) return next(err);
  const wantsJson = (req.get('Accept') || '').includes('json') || req.path.startsWith('/api/');
  if (wantsJson) {
    return res.status(status).json({ error: err.message || 'Permintaan gagal.', ...(err.reason ? { reason: err.reason } : {}) });
  }
  res.status(status).type('html').send(downPage(status));
});

const ready = (async () => {
  try {
    await ensureBooted();
  } catch (e) {
    if (db.isDown() || e.reason === 'db_down') {
      // Koneksi ke Supabase gagal: tetap jalankan proses dalam mode
      // perawatan. Gate di awal menolak semua permintaan dan mengulang boot
      // sampai ada percobaan koneksi yang berhasil.
      console.error(`[db] mode perawatan aktif: koneksi Supabase gagal (${e && e.message}). Semua permintaan ditolak sampai pulih.`);
      if (require.main === module) {
        app.listen(PORT, () => console.log(`Ciel Store mode perawatan di http://localhost:${PORT}`));
      }
      return;
    }
    // Gagal bukan karena koneksi (SQL salah / konfigurasi): hentikan di VPS,
    // lempar ke penangkap ready di serverless. Tanpa fallback.
    console.error(`[db] boot gagal: ${e && e.message}`);
    if (require.main === module) process.exit(1);
    throw e;
  }
  // Mode serverless (Vercel) tidak boleh listen: server.js diekspor berbentuk
  // function dan Vercel memanggilnya langsung; gerbang di awal menunggu boot.
  // node server.js di VPS tetap seperti biasa.
  if (require.main === module) {
    app.listen(PORT, () => console.log(`Ciel Store running on http://localhost:${PORT}`));
  }
})();
// Pasang penangkap kosong: request pertama bisa meng-await ready setelah
// rejection terjadi; tanpa ini Node menganggapnya unhandled rejection.
ready.catch(() => {});
// Vercel memuat server.js sebagai entry backend framework dan mensyaratkan
// export berupa function atau server; Express app sendiri memang function.
// Properti app dan ready disediakan untuk harness pengujian.
module.exports = app;
module.exports.app = app;
module.exports.ready = ready;
