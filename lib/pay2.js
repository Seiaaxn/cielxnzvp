const fetch = global.fetch;

/* Base URL Dongtube dikodekan langsung, bukan lewat .env: satu nilai ini
   menentukan origin invoice QRIS dan produk premium. Semua endpoint
   tinggal di host yang sama, https://dongtube.us.ci, sesuai docs.
   Database TIDAK lewat sini: data disimpan di Supabase (Postgres) lewat
   lib/db.js. Tidak ada lagi endpoint OTP di file ini — toko ini hanya
   menjual aplikasi premium. */
const ORIGIN_URL = 'https://dongtube.us.ci';
const BASE_URL = `${ORIGIN_URL}/api/v1`;
const BASE = () => BASE_URL;
const ORIGIN = () => ORIGIN_URL;
const KEY = () => String(process.env.PAY2_API_KEY || '').trim();

const cache = new Map();
async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.val;
  const val = await fn();
  cache.set(key, { exp: Date.now() + ttlMs, val });
  if (cache.size > 400) for (const [k, v] of cache) if (v.exp <= Date.now()) cache.delete(k);
  return val;
}
function dropCache(prefix) { for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k); }

/* Batas waktu per panggilan API pay2. Tanpa batas, satu fetch yang menggantung
   membuat permintaan tidak pernah selesai dan fungsi Vercel dibunuh sebelum
   sempat membalas (FUNCTION_INVOCATION_FAILED). 8 detik aman di bawah batas
   durasi fungsi, dan kegagalannya berakhir sebagai error jujur di error
   middleware, bukan proses mati. */
const TIMEOUT_MS = 8000;

async function j(url, init) {
  let r;
  try {
    r = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    // Provider tidak terjangkau: buang seluruh cache supaya tidak ada data
    // basi yang disajikan, lalu lempar sebagai kegagalan keras (tanpa fallback).
    cache.clear();
    e.status = 503;
    e.reason = 'db_down';
    throw e;
  }
  const t = await r.text();
  let d = null;
  try { d = t ? JSON.parse(t) : null; } catch { d = null; }
  if (!r.ok) {
    cache.clear();
    const err = new Error((d && (d.error || d.message)) || `HTTP ${r.status}`);
    err.status = r.status;
    err.reason = (d && d.reason) || (r.status >= 500 ? 'db_down' : null);
    throw err;
  }
  if (!d || typeof d !== 'object') {
    // Status sukses tetapi isi tidak valid dianggap kegagalan, bukan data kosong.
    cache.clear();
    const err = new Error('Respons provider bukan JSON valid.');
    err.status = 502;
    err.reason = 'db_down';
    throw err;
  }
  return d;
}
const v1Get = (path) => j(`${BASE()}${path}`, { headers: { 'X-API-Key': KEY() } });

/* ================= produk premium =================
   Endpoint premium tinggal di API Dongtube yang sama (dongtube.us.ci),
   jadi dipanggil langsung ke ORIGIN() seperti endpoint lainnya — tidak
   ada lagi origin kedua atau fallback. */
const premGet = (path) => j(`${ORIGIN()}/api/prem${path}`, { headers: { 'X-API-Key': KEY() } });
const premPost = (path, body) => j(`${ORIGIN()}/api/prem${path}`, {
  method: 'POST',
  headers: { 'X-API-Key': KEY(), 'Content-Type': 'application/json' },
  body: JSON.stringify(body || {}),
});

const pay2 = {
  base: BASE,
  origin: ORIGIN,
  key: KEY,
  dropCache,

  invoiceCreate: (amount) => v1Get(`/invoice?amount=${encodeURIComponent(amount)}`),
  // Docs: GET /api/v1/invoice/status?invoice_id={invoice_id}
  invoiceStatus: (id) => v1Get(`/invoice/status?invoice_id=${encodeURIComponent(id)}`),

  /* Saldo akun Dongtube dari API Key (docs: GET /api/v1/balance -> { balance }).
     Dipakai panel admin supaya saldo yang tampil sama dengan saldo asli di
     Dongtube, bukan angka demo. Di-cache 60 detik seperti katalog. */
  balance: () => cached('pay2:balance', 60000, () => v1Get('/balance')),

  /* Produk premium (aplikasi): katalog live, order, status, dan stok.
     Katalog di-cache 60 detik; order/status/stok selalu langsung ke
     provider karena menentukan pengiriman akun. */
  premProducts: () => cached('prem:products', 60000, () => premGet('/products')),
  premOrder: (payload) => premPost('/order', payload),
  premStatus: (orderId) => premGet(`/status/${encodeURIComponent(orderId)}`),
  premStock: (productId) => premGet(`/stock/${encodeURIComponent(productId)}`),
};

module.exports = pay2;
