/* Satu-satunya jalur data Vayrei Store: PostgreSQL di Supabase, lewat driver
   `pg`. Tidak ada database lokal, tidak ada driver lain, tidak ada fallback;
   seluruh data hanya ada di database ini, sama di VPS dan Vercel.

   Seluruh kode aplikasi (server.js, lib/session-store.js) memakai antarmuka
   yang sama seperti sebelumnya — query(sql, params) dengan placeholder `?`
   gaya SQLite — dan db.js yang menerjemahkannya ke Postgres (`$1, $2, ...`)
   sebelum dikirim. Jadi tidak ada query di luar file ini yang perlu tahu
   bahwa transportnya berubah.

   Klasifikasi error:
   - Error koneksi/transport (jaringan mati, timeout, autentikasi gagal,
     database tidak ada, terlalu banyak koneksi) -> koneksi ditandai down,
     permintaan berikutnya ditolak semua (503 perawatan) sampai ada percobaan
     koneksi yang berhasil.
   - Error aplikasi (SQL salah, tabel/kolom tidak ada, unique violation,
     dan sejenisnya) -> error diteruskan apa adanya sebagai kegagalan
     aplikasi (bukan mode perawatan), sama seperti aturan HTTP 400 dulu. */
const { Pool, types } = require('pg');

/* BIGINT (id, epoch detik/ms, COUNT(*)) dikembalikan pg sebagai string
   secara default. Seluruh kode aplikasi mengharapkan angka JS (contoh:
   new Date(created_at * 1000), perbandingan expires_at_ms), jadi parse
   ke number di sini sekali saja. Nilai-nilainya (epoch dan id) jauh di
   bawah batas aman integer JS. */
if (types && typeof types.setTypeParser === 'function') {
  types.setTypeParser(20, (v) => parseInt(v, 10));
}

const DATABASE_URL = String(process.env.DATABASE_URL || '').trim();

let pool = null;
function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: DATABASE_URL,
      max: 2, // kecil, cocok untuk serverless/Vercel
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 5000,
      statement_timeout: 8000,
      ssl: { rejectUnauthorized: false }, // wajib untuk Supabase
    });
    // Kegagalan koneksi idle tidak boleh mematikan proses tanpa jejak.
    if (typeof pool.on === 'function') pool.on('error', (e) => markDown(`pool error: ${e && e.message}`));
  }
  return pool;
}

let down = false;
const isDown = () => down;

function markDown(reason) {
  if (down) return;
  down = true;
  console.error(`[db] koneksi Supabase gagal, semua proses berhenti sampai pulih: ${reason}`);
}

/* Kode error pg yang berarti koneksi/transport mati, bukan salah query:
   28P01 = password salah, 3D000 = database tidak ada,
   53300 = terlalu banyak koneksi, 57P01/57P02/57P03 = admin shutdown /
   crash recovery / cannot connect now. Error tanpa kode (ECONNREFUSED,
   ETIMEDOUT, DNS, reset) dikenali dari pesannya. */
const DOWN_CODES = new Set(['28P01', '3D000', '53300', '57P01', '57P02', '57P03']);
function isDownError(e) {
  if (!e) return false;
  if (e.code && DOWN_CODES.has(e.code)) return true;
  if (!e.code) {
    return /ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|EAI_AGAIN|ECONNRESET|EPIPE|timeout|timed out|connection terminated/i
      .test(String(e.message || ''));
  }
  return false;
}

/* Terjemahkan placeholder `?` gaya SQLite menjadi `$1, $2, ...` gaya pg.
   Aman karena tidak ada string SQL di kode ini yang mengandung `?` literal
   (tidak ada LIKE, tidak ada operator JSON); semua `?` adalah placeholder.
   `undefined` diubah menjadi null karena pg menolak nilai undefined. */
function rewrite(sql, params) {
  let i = 0;
  const text = String(sql).replace(/\?/g, () => `$${++i}`);
  const values = (params || []).map((v) => (v === undefined ? null : v));
  return { text, values };
}

async function query(sql, params = [], opts = {}) {
  if (!DATABASE_URL) {
    // Tanpa connection string, database tidak terjangkau sama sekali:
    // perlakukan sebagai koneksi mati (db_down) supaya proses masuk mode
    // perawatan 503 dan tetap hidup, bukan berhenti sebagai kesalahan
    // konfigurasi fatal.
    markDown('DATABASE_URL kosong; akses database Supabase ditolak.');
    const err = new Error('DATABASE_URL kosong; akses database Supabase ditolak.');
    err.status = 503;
    err.reason = 'db_down';
    throw err;
  }
  const { text, values } = rewrite(sql, params);
  let res;
  try {
    res = await getPool().query(text, values);
  } catch (e) {
    // opts.expectFail: untuk statement yang memang boleh gagal (migrasi
    // skema legacy); kegagalan itu tidak dihitung sebagai koneksi mati.
    if (isDownError(e)) {
      if (!opts.expectFail) markDown(e && e.message);
      const err = new Error(`Supabase tidak terjangkau: ${e && e.message}`);
      err.status = 503;
      err.reason = 'db_down';
      throw err;
    }
    throw e; // error aplikasi (SQL salah, unique violation, ...): koneksi sehat
  }
  down = false;
  // SELECT -> rows + count. Perintah tulis -> changes (rowCount) dan
  // lastInsertRowid dari RETURNING id bila query memakainya (0 bila tidak).
  const lastInsertRowid = res.rows && res.rows[0] && res.rows[0].id != null
    ? Number(res.rows[0].id) : 0;
  if (res.command === 'SELECT') return { rows: res.rows, count: res.rowCount };
  return { rows: res.rows, count: res.rowCount, changes: res.rowCount, lastInsertRowid };
}

async function ensureTables() {
  // Epoch detik disimpan sebagai BIGINT supaya semua aritmatika waktu di JS
  // (new Date(created_at * 1000), perbandingan created_at >= ...) tidak
  // berubah. Uang memakai DOUBLE PRECISION supaya pg mengembalikan angka JS,
  // bukan string seperti NUMERIC.
  await query(`CREATE TABLE IF NOT EXISTS web_users (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    balance DOUBLE PRECISION NOT NULL DEFAULT 0,
    role TEXT NOT NULL DEFAULT 'user',
    markup_percent DOUBLE PRECISION NOT NULL DEFAULT 30,
    created_at BIGINT NOT NULL DEFAULT (extract(epoch from now()))::bigint
  )`);
  await query(`CREATE TABLE IF NOT EXISTS web_orders (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL,
    pay2_id TEXT,
    country_id TEXT,
    service_name TEXT,
    service_code TEXT,
    product_id TEXT,
    phone TEXT,
    otp_code TEXT,
    otp_message TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    cost_price DOUBLE PRECISION NOT NULL,
    charged_price DOUBLE PRECISION NOT NULL,
    profit DOUBLE PRECISION NOT NULL DEFAULT 0,
    refunded INTEGER NOT NULL DEFAULT 0,
    expires_at_ms BIGINT,
    created_at BIGINT NOT NULL DEFAULT (extract(epoch from now()))::bigint,
    updated_at BIGINT NOT NULL DEFAULT (extract(epoch from now()))::bigint
  )`);
  await query(`CREATE TABLE IF NOT EXISTS web_prem_orders (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL,
    dongtube_order_id TEXT,
    product_id TEXT,
    product_name TEXT,
    variant_label TEXT,
    account_json TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    cost_price DOUBLE PRECISION NOT NULL,
    charged_price DOUBLE PRECISION NOT NULL,
    profit DOUBLE PRECISION NOT NULL DEFAULT 0,
    refunded INTEGER NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL DEFAULT (extract(epoch from now()))::bigint,
    updated_at BIGINT NOT NULL DEFAULT (extract(epoch from now()))::bigint
  )`);
  await query(`CREATE TABLE IF NOT EXISTS web_deposits (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL,
    reference TEXT NOT NULL UNIQUE,
    amount INTEGER NOT NULL,
    fee INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    qris_image TEXT,
    created_at BIGINT NOT NULL DEFAULT (extract(epoch from now()))::bigint,
    expired_at BIGINT,
    paid_at BIGINT
  )`);
  await query(`CREATE TABLE IF NOT EXISTS web_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`);
  await query(`CREATE TABLE IF NOT EXISTS web_sessions (
    sid TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    expires BIGINT NOT NULL
  )`);
  // Kolom yang ditambahkan belakangan untuk skema lama: IF NOT EXISTS
  // membuat migrasi ini idempoten tanpa perlu menangani "duplicate column".
  for (const col of ['service_code TEXT', 'otp_message TEXT', 'refunded INTEGER NOT NULL DEFAULT 0', 'expires_at_ms BIGINT']) {
    await query(`ALTER TABLE web_orders ADD COLUMN IF NOT EXISTS ${col}`);
  }
  // Indeks untuk kueri per-pengguna (lencana bottom bar, riwayat, dashboard):
  // dibuat sekali dan membuat COUNT/daftar per user konstan walau tabel besar.
  await query('CREATE INDEX IF NOT EXISTS idx_orders_user ON web_orders(user_id)');
  await query('CREATE INDEX IF NOT EXISTS idx_prem_orders_user ON web_prem_orders(user_id)');
  await query('CREATE INDEX IF NOT EXISTS idx_deposits_user ON web_deposits(user_id)');
}

async function getOne(sql, params = []) {
  const r = await query(sql, params);
  if (!Array.isArray(r.rows)) throw new Error('Respons SELECT tidak berbentuk rows array.');
  return r.rows[0] || null;
}
async function getAll(sql, params = []) {
  const r = await query(sql, params);
  if (!Array.isArray(r.rows)) throw new Error('Respons SELECT tidak berbentuk rows array.');
  return r.rows;
}

module.exports = { ensureTables, query, getOne, getAll, isDown };
