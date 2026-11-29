/* Verifikasi migrasi database ke Supabase (Postgres) TANPA Supabase live:
   server.js yang asli di-boot melawan pg-mem (Postgres in-memory) dengan
   memonkey-patch require('pg') sebelum server.js dimuat, lalu diuji lewat
   HTTP sungguhan. API Dongtube di-stub (bukan yang diuji di sini).

   Jalankan: node scripts/verify-supabase.js
   Keluar 0 bila semua cek lolos, 1 bila ada yang gagal. */
const path = require('path');
const assert = require('assert');

process.env.DATABASE_URL = 'postgres://test:test@localhost:5432/test';
process.env.SESSION_SECRET = 'verify-secret-0123456789abcdef';
process.env.ADMIN_USERNAME = 'admin';
process.env.ADMIN_PASSWORD = 'adminpass123';
process.env.PAY2_API_KEY = 'dummy-key';
process.env.STORE_WA = '6285863756942';

// 1. Ganti driver `pg` dengan adapter pg-mem sebelum ada yang me-require-nya.
const { newDb, DataType } = require('pg-mem');
const pgPath = require.resolve('pg', { paths: [path.join(__dirname, '..')] });
const memDb = newDb();
// pg-mem belum mengimplementasikan date_trunc (dipakai statistik bulanan
// admin): daftarkan implementasinya di sini. Ini keterbatasan pg-mem saja;
// Postgres asli punya date_trunc bawaan.
memDb.public.registerFunction({
  name: 'date_trunc',
  args: [DataType.text, DataType.timestamptz],
  returns: DataType.timestamptz,
  implementation: (unit, ts) => {
    const d = new Date(ts);
    if (unit === 'month') return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
    return d;
  },
});
require.cache[pgPath] = {
  id: pgPath, filename: pgPath, loaded: true,
  exports: memDb.adapters.createPg(),
};

// 2. Stub permukaan API Dongtube yang disentuh render halaman / alur beli.
//    (Yang diuji di sini adalah lapisan SQL + rute, bukan API Dongtube.)
const pay2 = require('../lib/pay2');
pay2.countries = async () => ({ countries: [{ id: 7, name: 'Indonesia', flag: 'ID' }], default: 7 });
pay2.services = async () => ({ services: [] });
pay2.operators = async () => ({ operators: [] });
pay2.ordersList = async () => ({ orders: [] });
pay2.premProducts = async () => ({
  products: [{ id: 'dt-102', name: 'CapCut Pro 1 Minggu', price: 8450, stock: 10, status: 'active' }],
});
pay2.premOrder = async () => ({
  order: {
    _id: 'prem-1', status: 'success',
    accounts: [{ email: 'capcut@vayrei.test', password: 'rahasia123', cara_login: 'Login dengan email di atas' }],
  },
});
pay2.premStatus = async () => ({
  order: {
    _id: 'prem-1', status: 'success',
    accounts: [{ email: 'capcut@vayrei.test', password: 'rahasia123', cara_login: 'Login dengan email di atas' }],
  },
});

const db = require('../lib/db');
const app = require('../server');
const ready = app.ready;

let pass = 0;
let fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, extra ? `- ${extra}` : ''); }
}
async function check(name, fn) {
  try { await fn(); ok(name, true); }
  catch (e) { ok(name, false, e.message); }
}

// Klien HTTP minimal dengan cookie jar.
function makeClient(port) {
  let jar = '';
  async function req(method, p, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (jar) headers.Cookie = jar;
    let body;
    if (opts.form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(opts.form).toString();
    } else if (opts.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.json);
    }
    const res = await fetch(`http://127.0.0.1:${port}${p}`, {
      method, headers, body, redirect: 'manual',
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) jar = setCookie.split(';')[0];
    const text = await res.text();
    return { status: res.status, text, location: res.headers.get('location') };
  }
  return { req, get jar() { return jar; } };
}

(async () => {
  // Boot server asli (ensureTables + probe + seed admin) melawan pg-mem.
  try {
    await Promise.race([
      ready,
      new Promise((_, rej) => setTimeout(() => rej(new Error('boot timeout 15s')), 15000)),
    ]);
    ok('boot: ready terpenuhi (ensureTables + probe + seed admin)', true);
  } catch (e) {
    ok('boot: ready terpenuhi (ensureTables + probe + seed admin)', false, e.message);
    process.exit(1);
  }

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = server.address().port;
  const user = makeClient(port);
  const admin = makeClient(port);

  await check('GET / -> 200, berisi Vayrei Store', async () => {
    const r = await user.req('GET', '/');
    assert.strictEqual(r.status, 200);
    assert.ok(r.text.includes('Vayrei Store'), 'tidak ada teks Vayrei Store');
  });

  let userId;
  await check('POST /register -> 302 ke /otp + cookie sesi', async () => {
    const r = await user.req('POST', '/register', { form: { username: 'tester', email: 'tester@test.local', password: 'rahasia123' } });
    assert.strictEqual(r.status, 302, `status ${r.status}: ${r.text.slice(0, 200)}`);
    assert.ok(String(r.location).includes('/otp'), `location ${r.location}`);
    assert.ok(user.jar.includes('connect.sid'), 'tidak ada cookie sesi');
    const row = await db.getOne('SELECT id,balance,role FROM web_users WHERE email=?', ['tester@test.local']);
    assert.ok(row && row.id, 'user tidak tercatat di DB');
    assert.strictEqual(row.balance, 0);
    userId = row.id;
  });

  await check('GET /otp sebagai user login -> 200', async () => {
    const r = await user.req('GET', '/otp');
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(r.text.includes('Dashboard OTP') || r.text.includes('OTP'), 'halaman OTP tidak ter-render');
  });

  await check('GET /otp/orders (riwayat, DB only) -> 200', async () => {
    const r = await user.req('GET', '/otp/orders');
    assert.strictEqual(r.status, 200, `status ${r.status}`);
  });

  await check('GET /toko -> 200, berisi CapCut Pro', async () => {
    const r = await user.req('GET', '/toko');
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(r.text.includes('CapCut Pro'), 'produk tidak tampil');
  });

  await check('GET /produk/capcut -> 200, berisi varian instan', async () => {
    const r = await user.req('GET', '/produk/capcut');
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(r.text.includes('Private — 1 Minggu (Instan)'), 'varian instan tidak tampil');
  });

  await check('GET /pesanan (kosong) -> 200', async () => {
    const r = await user.req('GET', '/pesanan');
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(r.text.includes('Belum ada pesanan'), 'empty state tidak tampil');
  });

  await check('GET /deposit + GET /profile -> 200', async () => {
    const d = await user.req('GET', '/deposit');
    const p = await user.req('GET', '/profile');
    assert.strictEqual(d.status, 200, `deposit ${d.status}`);
    assert.strictEqual(p.status, 200, `profile ${p.status}`);
  });

  await check('GET /admin sebagai user biasa -> redirect (bukan 200)', async () => {
    const r = await user.req('GET', '/admin');
    assert.ok(r.status === 302 || r.status === 303, `status ${r.status}`);
    assert.ok(String(r.location).includes('/otp'), `location ${r.location}`);
  });

  await check('Login admin + GET /admin -> 200 (COUNT/SUM/date_trunc jalan)', async () => {
    const l = await admin.req('POST', '/login', { form: { login: 'admin', password: 'adminpass123' } });
    assert.strictEqual(l.status, 302, `login admin ${l.status}: ${l.text.slice(0, 200)}`);
    const r = await admin.req('GET', '/admin');
    assert.strictEqual(r.status, 200, `admin ${r.status}`);
    assert.ok(r.text.includes('Admin'), 'halaman admin tidak ter-render');
  });

  await check('Alur beli premium: top up saldo via admin, order, akun tampil', async () => {
    // Admin menambah saldo user (menguji UPDATE + GREATEST path tidak rusak).
    const top = await admin.req('POST', '/admin/balance', { form: { user_id: String(userId), amount: '50000' } });
    assert.ok([302, 303].includes(top.status), `topup ${top.status}`);
    const before = await db.getOne('SELECT balance FROM web_users WHERE id=?', [userId]);
    assert.strictEqual(before.balance, 50000, `saldo ${before.balance}`);

    // Beli CapCut varian 1 (Private — 1 Minggu, instan, live 8450 -> jual 11000).
    const order = await user.req('POST', '/toko/order', { json: { product_id: 'capcut', variant_index: 1 } });
    assert.strictEqual(order.status, 200, `order ${order.status}: ${order.text.slice(0, 300)}`);
    const payload = JSON.parse(order.text);
    assert.ok(payload.success, `order tidak sukses: ${order.text.slice(0, 200)}`);
    assert.strictEqual(payload.order.status, 'success');

    // Saldo terpotong 11000, akun tersimpan di web_prem_orders.
    const after = await db.getOne('SELECT balance FROM web_users WHERE id=?', [userId]);
    assert.strictEqual(after.balance, 39000, `saldo setelah beli ${after.balance}`);
    const prow = await db.getOne('SELECT * FROM web_prem_orders WHERE user_id=?', [userId]);
    assert.ok(prow && prow.status === 'success', 'baris web_prem_orders tidak ada/salah');
    assert.ok(String(prow.account_json).includes('capcut@vayrei.test'), 'akun tidak tersimpan');

    // Halaman pesanan menampilkan akun.
    const p = await user.req('GET', '/pesanan');
    assert.strictEqual(p.status, 200, `pesanan ${p.status}`);
    assert.ok(p.text.includes('capcut@vayrei.test'), 'akun tidak tampil di /pesanan');
  });

  await check('ensureTables idempoten: tabel ada, data bertahan setelah boot ulang', async () => {
    // CATATAN pg-mem: CREATE TABLE IF NOT EXISTS yang dijalankan kedua kali
    // selalu gagal di pg-mem ("parts have not been read by the query
    // planner") — bahkan untuk tabel sepele tanpa default expression. Itu
    // keterbatasan pg-mem, bukan Postgres asli (di Postgres pernyataan ini
    // valid dan no-op bila tabel sudah ada). Jadi yang diverifikasi di sini:
    // (a) keenam tabel + indeks memang terbentuk saat boot, (b) pemanggilan
    // ulang hanya gagal dengan error parser pg-mem itu dan BUKAN error lain,
    // (c) data tetap utuh sesudahnya.
    const tables = await db.getAll(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'web_%'"
    );
    const names = tables.map((t) => t.table_name).sort();
    assert.deepStrictEqual(names, ['web_deposits', 'web_orders', 'web_prem_orders', 'web_sessions', 'web_settings', 'web_users']);
    let secondErr = null;
    try { await db.ensureTables(); } catch (e) { secondErr = e; }
    assert.ok(secondErr, 'pemanggilan kedua seharusnya gagal di pg-mem');
    assert.ok(
      String(secondErr.message).includes('parts have not been read'),
      `error kedua bukan error parser pg-mem yang dikenal: ${secondErr.message.slice(0, 200)}`
    );
    const row = await db.getOne('SELECT id FROM web_users WHERE email=?', ['tester@test.local']);
    assert.ok(row && row.id === userId, 'data hilang setelah ensureTables ulang');
  });

  await check('Sesi bertahan antar request (baca ulang /profile)', async () => {
    const r = await user.req('GET', '/profile');
    assert.strictEqual(r.status, 200, `profile ${r.status}`);
    assert.ok(r.text.includes('tester@test.local'), 'sesi tidak terbaca dari web_sessions');
  });

  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
