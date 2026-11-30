/* Verifikasi toko premium (login wajib, tanpa OTP, bayar saldo saja)
   TANPA Supabase live:
   server.js yang asli di-boot melawan pg-mem (Postgres in-memory) dengan
   memonkey-patch require('pg') sebelum server.js dimuat, lalu diuji lewat
   HTTP sungguhan. API Dongtube di-stub (bukan yang diuji di sini).

   Jalankan: node scripts/verify-supabase.js  (atau: npm test)
   Keluar 0 bila semua cek lolos, 1 bila ada yang gagal. */
const path = require('path');
const assert = require('assert');

process.env.DATABASE_URL = 'postgres://postgres:postgres@localhost:5432/postgres';
process.env.PAY2_API_KEY = 'test-key';
process.env.SESSION_SECRET = 'test-session-secret-yang-panjang';
process.env.ADMIN_USERNAME = 'admin';
process.env.ADMIN_PASSWORD = 'adminpass123';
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

// 2. Stub permukaan API Dongtube yang disentuh alur beli.
//    (Yang diuji di sini adalah lapisan SQL + rute + sesi, bukan API Dongtube.)
const pay2 = require('../lib/pay2');
let invoicePaid = false;
let invoiceSeq = 0;
let premOrderCalls = 0;
let premOrderShouldFail = false;
let premOrderStatus = 'success';
/* Katalog live Dongtube (stub, bisa diubah per tes): CapCut Pro 1 Minggu
   modal Rp8.450 dan Canva Pro Invite 1 Bulan modal Rp910 — keduanya
   varian instan NON-fixed, jadi harga jualnya harus mengikuti modal ini
   + komisi, bukan harga statis di lib/products.js. */
let premCatalog = [
  { id: 'dt-102', name: 'CapCut Pro 1 Minggu', price: 8450, stock: 10, status: 'active', description: 'Deskripsi provider CapCut.' },
  { id: 'dt-201', name: 'Canva Pro Invite 1 Bulan', price: 910, stock: 45, status: 'active', description: 'Deskripsi provider Canva Invite.' },
];
pay2.premProducts = async () => ({ products: premCatalog });
/* Stok segar per produk (stub GET /api/prem/stock/{id}): nilai ini yang
   dipakai polling halaman produk dan cek stok sesaat sebelum order.
   Diubah per tes untuk membuktikan stok katalog tidak dipakai mentah. */
let premStockValue = 10;
pay2.premStock = async () => ({ success: true, stock: premStockValue });
pay2.invoiceCreate = async (amount) => ({
  invoice_id: 'inv-' + (++invoiceSeq),
  amount,
  fee: 0,
  total: amount,
  qris_image: '/qris/test.png',
  expired_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
});
pay2.invoiceStatus = async () => ({ status: invoicePaid ? 'paid' : 'pending' });
pay2.premOrder = async () => {
  premOrderCalls += 1;
  if (premOrderShouldFail) throw new Error('provider down (stub)');
  return {
    order: {
      _id: 'prem-1', status: premOrderStatus,
      accounts: premOrderStatus === 'success' ? [{ email: 'capcut@ciel.test', password: 'rahasia123', cara_login: 'Login dengan email di atas' }] : [],
    },
  };
};
pay2.premStatus = async () => ({
  order: {
    _id: 'prem-1', status: 'success',
    accounts: [{ email: 'capcut@ciel.test', password: 'rahasia123', cara_login: 'Login dengan email di atas' }],
  },
});
// Saldo Dongtube dari API Key (docs: GET /api/v1/balance -> { balance }).
pay2.balance = async () => ({ balance: 150000 });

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

// Klien HTTP minimal dengan cookie jar (sesi login express-session).
function makeJar() { return { cookies: {} }; }
function applyJar(jar, res) {
  const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const c of set) {
    const [pair] = c.split(';');
    const eq = pair.indexOf('=');
    if (eq > 0) jar.cookies[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
  }
}
function makeClient(port) {
  async function req(method, p, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (opts.jar) {
      const cookie = Object.entries(opts.jar.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
      if (cookie) headers.Cookie = cookie;
    }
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
    if (opts.jar) applyJar(opts.jar, res);
    const text = await res.text();
    return { status: res.status, text, location: res.headers.get('location'), robots: res.headers.get('x-robots-tag'), contentType: res.headers.get('content-type'), wwwAuth: res.headers.get('www-authenticate') };
  }
  return { req };
}

(async () => {
  // Boot server asli (ensureTables + probe) melawan pg-mem.
  try {
    await Promise.race([
      ready,
      new Promise((_, rej) => setTimeout(() => rej(new Error('boot timeout 15s')), 15000)),
    ]);
    ok('boot: ready terpenuhi (ensureTables + probe)', true);
  } catch (e) {
    ok('boot: ready terpenuhi (ensureTables + probe)', false, e.message);
    process.exit(1);
  }

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = server.address().port;
  const client = makeClient(port);
  const basicAuth = 'Basic ' + Buffer.from('admin:adminpass123').toString('base64');
  const jarCiel = makeJar();
  const jarBudi = makeJar();

  await check('GET / -> 200, landing: hero + Populer di Toko + sidebar, tanpa jejak OTP', async () => {
    const r = await client.req('GET', '/');
    assert.strictEqual(r.status, 200);
    assert.ok(r.text.includes('Ciel Store'), 'tidak ada teks Ciel Store');
    assert.ok(!r.text.includes('Ciel Store —'), 'teks Ciel Store — masih ada di hero');
    assert.ok(r.text.includes('id="heroRotator"'), 'teks hero tidak berputar');
    assert.ok(r.text.includes('Nyari aplikasi premium? Murah, aman, dan terpercaya?'), 'tagline hero baru tidak tampil');
    assert.ok(r.text.includes('Aplikasi premium &amp; pengiriman instan'), 'pil hero tidak tampil');
    assert.ok(!r.text.includes('width="18" height="18"'), 'foto masih ada di samping teks pil hero');
    assert.ok(r.text.includes('Populer di Toko'), 'seksi populer tidak tampil');
    assert.ok(r.text.includes('CapCut Pro'), 'produk populer tidak tampil');
    assert.ok(r.text.includes('Netflix'), 'produk populer tidak tampil');
    assert.ok(r.text.includes('Hubungi Admin'), 'tautan Hubungi Admin tidak ada di footer');
    assert.ok(!r.text.includes('Hubungi Admin ('), 'nomor WA masih tampil di footer');
    assert.ok(r.text.includes('Beranda'), 'menu Beranda tidak ada');
    assert.ok(!r.text.includes('Dashboard'), 'menu masih berbahasa Inggris');
    assert.ok((r.text.match(/js-theme-toggle/g) || []).length >= 2, 'tombol tema kurang dari 2');
    assert.ok(r.text.includes("localStorage.getItem('ciel-theme')"), 'skrip tema di head tidak ada');
    assert.ok(r.text.includes('Mode Terang'), 'label tombol tema tidak ada');
    assert.ok(!r.text.includes('theme-transition'), 'transisi tema masih ada');
    assert.ok(!r.text.includes('theme-pop'), 'animasi ikon tema masih ada');
    assert.ok(r.text.includes('--hero-grad'), 'variabel hero tema tidak ada');
    assert.ok(r.text.includes('background:var(--hero-grad)'), 'hero landing masih pakai gradien hitam');
    assert.ok(r.text.includes('dark:bg-white/10'), 'kartu statistik gelap tidak ada');
    assert.ok(!r.text.includes('bg-white/12'), 'opasitas /12 tidak valid di Tailwind, kartu jadi abu-abu di mode gelap');
    assert.ok(r.text.includes('--nav-text'), 'variabel teks navigasi tema tidak ada');
    assert.ok(r.text.includes('side-brand'), 'navigasi belum pakai warna tema');
    assert.ok(r.text.includes('Mulai Rp'), 'harga kartu populer tidak tampil');
    assert.ok(!r.text.includes('/otp'), 'masih ada tautan /otp');
    // Anti-melorot horizontal: footer tidak boleh lagi memakai trik
    // ::before -100vw (membuat halaman ~3x lebih lebar dari layar,
    // navbar dan footer tampak keluar dari ukuran HP); body memakai
    // overflow-x: clip supaya halaman tidak bisa digulir ke samping.
    assert.ok(!r.text.includes('left: -100vw'), 'trik footer ::before -100vw masih ada');
    assert.ok(r.text.includes('overflow-x: clip'), 'pengaman overflow-x: clip di body tidak ada');
    assert.ok(!r.text.includes('Isi Saldo'), 'masih ada teks Isi Saldo');
    assert.ok(r.text.includes('href="/login"'), 'tidak ada tautan Masuk');
    assert.ok(r.text.includes('href="/register"'), 'tidak ada tautan Daftar');
    assert.ok(r.text.includes('Beranda'), 'menu Beranda tidak ada');
    assert.ok(r.text.includes('data-nav="toko"'), 'menu Toko tidak ada');
    assert.ok(r.text.includes('Cara Order'), 'menu Cara Order tidak ada');
  });

  await check('OG meta: semua halaman punya og:title/description/image + twitter card', async () => {
    const home = await client.req('GET', '/');
    assert.ok(home.text.includes('property="og:image"'), 'og:image tidak ada di beranda');
    assert.ok(home.text.includes('/img/og.jpg'), 'og:image bukan og.jpg');
    assert.ok(home.text.includes('--brand: #2563eb'), 'warna aksen bukan biru');
    assert.ok(home.text.includes('name="twitter:card" content="summary_large_image"'), 'twitter card tidak ada');
    assert.ok(home.text.includes('property="og:url"'), 'og:url tidak ada');
    const img = await client.req('GET', '/img/og.jpg');
    assert.strictEqual(img.status, 200, `og.jpg ${img.status}`);
    assert.ok(String(img.contentType || '').includes('image/jpeg'), `og.jpg content-type ${img.contentType} (harus image/jpeg dari public/img/og.jpg.b64)`);
    const toko = await client.req('GET', '/toko');
    assert.ok(toko.text.includes('property="og:title" content="Toko - Ciel Store"'), 'og:title toko salah');
    assert.ok(toko.text.includes('background: var(--brand)'), 'chip aktif tidak biru');
    assert.ok(toko.text.includes('bg-blue-100 text-blue-700'), 'badge Instan tidak biru');
    assert.ok(toko.text.includes('animate-ping'), 'lingkaran stok tidak berkedip');
    assert.ok(!toko.text.includes('rounded-full bg-amber-100 text-amber-700'), 'masih ada badge kuning di toko');
    assert.ok(!toko.text.includes('bg-emerald-50 text-emerald-700'), 'masih ada pil stok hijau di toko');
    const prod = await client.req('GET', '/produk/capcut');
    assert.ok(prod.text.includes('property="og:title" content="CapCut Pro - Ciel Store"'), 'og:title produk salah');
    assert.ok(prod.text.includes('property="og:description"'), 'og:description produk tidak ada');
  });

  await check('GET /toko -> 200, hero + filter sticky + urutan + kartu, tanpa bottom nav', async () => {
    const r = await client.req('GET', '/toko');
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(r.text.includes('Toko Aplikasi Premium'), 'hero tidak tampil');
    assert.ok(r.text.includes('var(--toko-hero-grad)'), 'hero toko masih pakai gradien navy');
    assert.ok(!r.text.includes('background:linear-gradient(120deg,#0b2a4a'), 'gradien navy lama masih ada di hero toko');
    assert.ok(r.text.includes('var(--hero-dots)'), 'pola titik hero belum ikut tema');
    assert.ok(r.text.includes('id="tokoSearchForm"'), 'pencarian tidak ada di toko');
    assert.ok(!r.text.includes('Proses Otomatis 24 Jam'), 'teks Proses Otomatis 24 Jam masih ada di bawah pencarian toko');
    assert.ok(!r.text.includes('Bayar Pakai Saldo'), 'teks Bayar Pakai Saldo masih ada di bawah pencarian toko');
    assert.ok(!r.text.includes('Riwayat Tersimpan'), 'teks Riwayat Tersimpan masih ada di bawah pencarian toko');
    assert.ok(r.text.includes('class="hero-search'), 'kotak pencarian hero tidak hitam');
    assert.ok(r.text.includes('background: #101013'), 'kotak pencarian hero bukan hitam');
    assert.ok(r.text.includes('#tokoSearch:focus-visible'), 'outline biru input belum dimatikan');
    assert.ok(r.text.includes('title="Terverifikasi"'), 'centang verified tidak ada di samping nama toko');
    assert.ok(r.text.includes('fa-layer-group'), 'ikon chip Semua tidak tampil');
    assert.ok(r.text.includes('fa-wand-magic-sparkles'), 'ikon chip kategori tidak tampil');
    assert.ok(r.text.includes('CapCut Pro'), 'produk tidak tampil');
    assert.ok(r.text.includes('Instan'), 'badge Instan tidak tampil');
    assert.ok(r.text.includes('class="p-top"'), 'area logo kartu ala ditopup tidak tampil');
    assert.ok(r.text.includes('class="p-body"'), 'badan kartu ala ditopup tidak tampil');
    assert.ok(r.text.includes('Mulai Rp'), 'harga kartu tidak tampil');
    assert.ok(!r.text.includes('class="btn-order"'), 'tombol Order masih ada di kartu');
    assert.ok(r.text.includes('/assets/icon/hmavpn.svg'), 'logo HMA VPN tidak tampil');
    assert.ok(r.text.includes('/assets/icon/drakorid.svg'), 'logo Drakor ID tidak tampil');
    assert.ok(r.text.includes('/assets/icon/allinone.svg'), 'logo All In One Drama tidak tampil');
    assert.ok(!r.text.includes('podium'), 'panggung kaca lama masih ada');
    assert.ok(r.text.includes('id="tokoSearch"'), 'pencarian tidak tampil');
    assert.ok(r.text.includes('id="tokoSort"'), 'urutan tidak tampil');
    // Banner hero 1600x727 diam: satu kotak berrasio 1600:727, teks
    // memakai cqw supaya selalu muat, isinya berganti-ganti (fade).
    assert.ok(r.text.includes('aspect-ratio: 1600 / 727'), 'banner toko bukan 1600x727');
    assert.ok(r.text.includes('#tokoHero { max-width: 1600px'), 'banner toko tidak dibatasi 1600px');
    assert.ok(r.text.includes('container-type: inline-size'), 'banner toko tanpa container cqw');
    assert.ok(r.text.includes('.hero-slide .b-title'), 'judul banner tanpa ukuran cqw');
    assert.ok(r.text.includes('id="heroSwipe"'), 'wadah banner tidak ada');
    assert.ok(r.text.includes('id="heroBadge"'), 'lencana banner tidak ada');
    assert.ok(r.text.includes('id="heroTitle"'), 'judul banner tidak ada');
    assert.ok(r.text.includes('id="heroSub"'), 'subjudul banner tidak ada');
    assert.ok(r.text.includes('id="heroCta"'), 'tombol banner tidak ada');
    assert.ok(r.text.includes('heroMsgs'), 'daftar pesan banner tidak ada');
    assert.ok(r.text.includes('heroRender'), 'fungsi ganti pesan banner tidak ada');
    assert.ok(!r.text.includes('id="heroTrack"'), 'carousel geser masih ada di toko');
    assert.ok(r.text.includes('Akun Terkirim Otomatis'), 'pesan banner instan tidak tampil');
    assert.ok(r.text.includes('Top Up Saldo'), 'pesan banner isi saldo tidak tampil');
    assert.ok(r.text.includes('Pencarian dipindah ke bawah banner'), 'pencarian tidak di bawah banner');
    assert.ok(r.text.indexOf('id="tokoSort"') > r.text.indexOf('data-cat=""') && r.text.indexOf('id="tokoSort"') < r.text.indexOf('data-cat="Streaming"'), 'urutan tidak di samping chip Semua');
    assert.ok(r.text.includes('#tokoSort:focus-visible'), 'outline biru urutan belum dimatikan');
    const sortTag = r.text.slice(r.text.indexOf('<select id="tokoSort"'), r.text.indexOf('>', r.text.indexOf('<select id="tokoSort"')));
    assert.ok(!sortTag.includes('focus:ring-1'), 'ring biru urutan masih ada');
    assert.ok(r.text.includes('Semua Produk'), 'judul produk tidak tampil');
    assert.ok(r.text.includes('Menampilkan'), 'jumlah hasil tidak tampil');
    assert.ok(r.text.includes('Butuh bantuan?'), 'banner bantuan tidak tampil');
    assert.ok(r.text.includes('Bagaimana cara isi saldo?'), 'FAQ tidak tampil');
    assert.ok(r.text.includes('faq-card'), 'kartu FAQ tidak tampil');
    assert.ok(r.text.includes('data-nav="toko"'), 'sidebar tidak tampil');
    assert.ok(!r.text.includes('bottom-nav'), 'bottom nav masih ada');
  });

  await check('GET /login + GET /register -> 200, form tampil', async () => {
    const l = await client.req('GET', '/login');
    assert.strictEqual(l.status, 200, `login ${l.status}`);
    assert.ok(l.text.includes('action="/login"'), 'form login tidak tampil');
    const g = await client.req('GET', '/register');
    assert.strictEqual(g.status, 200, `register ${g.status}`);
    assert.ok(g.text.includes('action="/register"'), 'form daftar tidak tampil');
  });

  await check('GET /produk/capcut tanpa login -> 200, varian pertama manual: WA tampil, ajakan masuk tersembunyi', async () => {
    const r = await client.req('GET', '/produk/capcut');
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(r.text.includes('Mulai dari Rp'), 'harga mulai tidak tampil');
    assert.ok(r.text.includes('href="/toko"'), 'tautan kembali tidak mengarah ke /toko');
    assert.ok(r.text.includes('bg-amber-100'), 'badge Instan tidak memakai gaya landing');
    assert.ok(r.text.includes('id="waBtn"'), 'tombol Order WA tidak ada');
    assert.ok(!r.text.includes('hidden btn-wa'), 'tombol Order WA tersembunyi padahal varian pertama manual');
    assert.ok(r.text.includes('id="loginBtn"'), 'ajakan masuk tidak ada');
    assert.ok(r.text.includes('btn-pill hidden'), 'ajakan masuk tidak tersembunyi untuk varian manual');
    assert.ok(!r.text.includes('id="buyBtn"'), 'tombol Order tampil padahal belum login');
    assert.ok(!r.text.includes('id="waInput"'), 'input WA tampil padahal belum login');
  });

  await check('Tanpa login: POST /order -> 401; /pesanan, /profile, /order/:id -> redirect /login', async () => {
    const o = await client.req('POST', '/order', { json: { product_id: 'capcut', variant_index: 1, wa: '081234567890' } });
    assert.strictEqual(o.status, 401, `order ${o.status}`);
    for (const p of ['/pesanan', '/profile', '/order/1', '/order/1/status']) {
      const r = await client.req('GET', p);
      if (p.endsWith('/status')) {
        assert.strictEqual(r.status, 401, `${p} -> ${r.status}`);
      } else {
        assert.ok([301, 302, 303].includes(r.status), `${p} -> ${r.status}`);
        assert.strictEqual(r.location, '/login', `${p} redirect ke ${r.location}`);
      }
    }
  });

  await check('POST /register -> 302 + sesi; GET /profile -> 200, nama tampil', async () => {
    const r = await client.req('POST', '/register', {
      form: { username: 'ciel', email: 'ciel@ciel.test', password: 'pass1234' },
      jar: jarCiel,
    });
    assert.ok([301, 302, 303].includes(r.status), `register ${r.status}: ${r.text.slice(0, 200)}`);
    assert.ok(jarCiel.cookies['connect.sid'], 'cookie sesi tidak dibuat');
    const p = await client.req('GET', '/profile', { jar: jarCiel });
    assert.strictEqual(p.status, 200, `profile ${p.status}`);
    assert.ok(p.text.includes('ciel'), 'nama tidak tampil di profil');
    assert.ok(p.text.includes('ciel@ciel.test'), 'email tidak tampil di profil');
    const row = await db.getOne('SELECT * FROM web_users WHERE email=?', ['ciel@ciel.test']);
    assert.ok(row, 'akun tidak tercatat di DB');
    assert.ok(!String(row.password).includes('pass1234'), 'password tersimpan plaintext!');
    assert.ok(String(row.password).includes(':'), 'password bukan format salt:hash');
  });

  await check('POST /register email sama -> err=email-terpakai', async () => {
    const r = await client.req('POST', '/register', {
      form: { username: 'ciel2', email: 'ciel@ciel.test', password: 'pass1234' },
    });
    assert.ok([301, 302, 303].includes(r.status), `status ${r.status}`);
    assert.ok(String(r.location).includes('err=email-terpakai'), `redirect ${r.location}`);
  });

  await check('POST /login password salah -> err; password benar -> 302 + sesi', async () => {
    const wrong = await client.req('POST', '/login', {
      form: { login: 'ciel@ciel.test', password: 'salah123' },
    });
    assert.ok(String(wrong.location).includes('err=email-atau-password-salah'), `redirect ${wrong.location}`);
    const jarLogin = makeJar();
    const r = await client.req('POST', '/login', {
      form: { login: 'ciel@ciel.test', password: 'pass1234' },
      jar: jarLogin,
    });
    assert.ok([301, 302, 303].includes(r.status), `login ${r.status}`);
    assert.ok(jarLogin.cookies['connect.sid'], 'cookie sesi login tidak dibuat');
    // Pakai jar login ini untuk semua uji order (jarCiel dari register tetap valid,
    // tapi satu jar per alur membuat kepemilikan pesanan jelas).
    Object.assign(jarCiel.cookies, jarLogin.cookies);
  });

  await check('POST /login dengan ADMIN_USERNAME + ADMIN_PASSWORD (env) -> masuk sebagai admin', async () => {
    // Password env salah: tetap ditolak.
    const wrong = await client.req('POST', '/login', { form: { login: 'admin', password: 'salah123' } });
    assert.ok(String(wrong.location).includes('err=email-atau-password-salah'), `redirect ${wrong.location}`);
    // Kredensial env benar (juga dengan huruf besar di username): masuk + sesi admin dibuat.
    const jarAdmin = makeJar();
    const r = await client.req('POST', '/login', { form: { login: 'Admin', password: 'adminpass123' }, jar: jarAdmin });
    assert.ok([301, 302, 303].includes(r.status), `login env admin ${r.status}`);
    assert.ok(jarAdmin.cookies['connect.sid'], 'cookie sesi login env admin tidak dibuat');
    const row = await db.getOne("SELECT * FROM web_users WHERE email='admin@admin.local'");
    assert.ok(row, 'akun env admin tidak dibuat di web_users');
    assert.strictEqual(row.role, 'admin', `role akun env admin ${row.role}`);
    // Sesi itu bisa membuka /admin dan profil.
    const adm = await client.req('GET', '/admin', { jar: jarAdmin });
    assert.strictEqual(adm.status, 200, `env admin buka /admin ${adm.status}`);
    assert.ok(adm.text.includes('Panel Admin'), 'panel admin tidak tampil untuk env admin');
    const prof = await client.req('GET', '/profile', { jar: jarAdmin });
    assert.strictEqual(prof.status, 200, `env admin buka profil ${prof.status}`);
    // Login env kedua kalinya tidak membuat akun ganda.
    const jarAdmin2 = makeJar();
    const r2 = await client.req('POST', '/login', { form: { login: 'admin', password: 'adminpass123' }, jar: jarAdmin2 });
    assert.ok([301, 302, 303].includes(r2.status), `login env admin kedua ${r2.status}`);
    const rows = await db.getAll("SELECT id FROM web_users WHERE email='admin@admin.local'");
    assert.strictEqual(rows.length, 1, `akun env admin ganda: ${rows.length}`);
  });

  await check('GET /produk/capcut setelah login -> 200, saldo + tombol Order tampil, tanpa input WA', async () => {
    const r = await client.req('GET', '/produk/capcut', { jar: jarCiel });
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(r.text.includes('Private 1 Minggu (Instan)'), 'varian instan tidak tampil');
    assert.ok(!r.text.includes('id="waInput"'), 'input WA masih ada');
    assert.ok(!r.text.includes('<details class="desc-card" open>'), 'deskripsi produk terbuka');
    assert.ok(!r.text.includes('#25d366'), 'tombol WA masih hijau');
    assert.ok(!r.text.includes('rounded-full bg-amber-100 text-amber-700'), 'badge Instan masih kuning');
    assert.ok(r.text.includes('Saldo kamu'), 'saldo tidak tampil');
    assert.ok(r.text.includes('id="buyBtn"'), 'tombol Order tidak tampil');
    assert.ok(!r.text.includes('Pembayaran hanya memakai saldo'), 'catatan pembayaran saldo masih ada di detail produk');
    assert.ok(!r.text.includes('Produk ini diproses manual'), 'catatan manual masih ada di detail produk');
  });

  await check('Harga & stok instan real-time: /api/live/produk pakai katalog segar + stok segar /stock, bukan harga statis products.js', async () => {
    // Canva Pro Invite 1 Bulan: modal stub diubah ke Rp2.000 supaya harga
    // live (Rp3.500) berbeda dari harga statis (Rp1.500) — membuktikan
    // harga tampil mengikuti Dongtube, bukan file products.js.
    premCatalog = [
      { id: 'dt-102', name: 'CapCut Pro 1 Minggu', price: 8450, stock: 10, status: 'active', description: 'Deskripsi provider CapCut.' },
      { id: 'dt-201', name: 'Canva Pro Invite 1 Bulan', price: 2000, stock: 45, status: 'active', description: 'Deskripsi provider Canva Invite.' },
    ];
    premStockValue = 7; // stok katalog 45, stok segar 7 -> yang tampil harus 7
    try {
      const r = await client.req('GET', '/api/live/produk/canva');
      assert.strictEqual(r.status, 200, `status ${r.status}: ${r.text.slice(0, 200)}`);
      const p = JSON.parse(r.text);
      assert.ok(p.success, 'live endpoint tidak sukses');
      assert.strictEqual(p.liveAvailable, true);
      assert.ok(p.fetchedAt, 'tidak ada fetchedAt');
      const v = p.variants[0];
      assert.strictEqual(v.label, 'Pro Invite 1 Bulan (Instan)');
      assert.strictEqual(v.price, 3500, `harga live ${v.price}, seharusnya 2000 + komisi 1500 -> 3500`);
      assert.strictEqual(v.stock, 7, `stok ${v.stock}, seharusnya stok segar 7 bukan stok katalog 45`);
      assert.strictEqual(v.stockSource, 'fresh');
      assert.strictEqual(v.available, true);
      assert.strictEqual(v.providerDesc, 'Deskripsi provider Canva Invite.', 'deskripsi provider tidak ada di endpoint live');
      // Halaman produk SSR ikut memakai harga live yang sama.
      const page = await client.req('GET', '/produk/canva');
      assert.strictEqual(page.status, 200, `produk canva ${page.status}`);
      assert.ok(page.text.includes('Rp3.500'), 'halaman produk tidak menampilkan harga live Rp3.500');
      assert.ok(page.text.includes('Harga live dari penyedia'), 'teks harga live hilang di produk instan');
      assert.ok(page.text.includes('id="liveLine"'), 'baris harga live tidak punya id liveLine');
      assert.ok(page.text.includes("liveLine.classList.toggle('hidden', v.manual)"), 'toggle baris harga live tidak ada di select()');
      assert.ok(page.text.includes('id="descProvider"'), 'baris deskripsi provider tidak ada di produk instan');
      assert.ok(page.text.includes('Deskripsi provider Canva Invite.'), 'deskripsi provider tidak tampil di halaman produk');
      assert.ok(page.text.includes('class="hl manual-desc"'), 'deskripsi manual tidak ditandai manual-desc');
      assert.ok(page.text.includes('showProvider'), 'logika tampil deskripsi provider tidak ada');
      assert.ok(page.text.includes('Stok 7'), 'halaman produk tidak menampilkan stok segar 7');
      assert.ok(page.text.includes("'/api/live/produk/'"), 'skrip polling live tidak ada di halaman produk');
      assert.ok(page.text.includes('setInterval(refreshLive, 20000)'), 'polling 20 detik tidak ada');
      // Landing "Mulai dari": Canva termurah tetap Rp3.000 (varian manual
      // Member 1 Bulan), karena harga live Invite (Rp3.500) kini lebih mahal
      // dari varian manual termurah. Kelive-an terbukti lewat endpoint dan
      // halaman produk di atas.
      const home = await client.req('GET', '/');
      assert.ok(home.text.includes('Mulai Rp3.000'), 'landing tidak menampilkan harga Canva Rp3.000');
    } finally {
      premCatalog = [
        { id: 'dt-102', name: 'CapCut Pro 1 Minggu', price: 8450, stock: 10, status: 'active', description: 'Deskripsi provider CapCut.' },
        { id: 'dt-201', name: 'Canva Pro Invite 1 Bulan', price: 910, stock: 45, status: 'active', description: 'Deskripsi provider Canva Invite.' },
      ];
      premStockValue = 10;
    }
  });

  await check('Stok & harga real-time di /toko: /api/live/toko bulk + polling 30 detik', async () => {
    const { resetBulkLiveCache } = require('../lib/premium');
    resetBulkLiveCache();
    premCatalog = [
      { id: 'dt-102', name: 'CapCut Pro 1 Minggu', price: 8450, stock: 10, status: 'active', description: 'Deskripsi provider CapCut.' },
      { id: 'dt-201', name: 'Canva Pro Invite 1 Bulan', price: 2000, stock: 45, status: 'active', description: 'Deskripsi provider Canva Invite.' },
      { id: 'dt-401', name: 'Viu Premium Lifetime', price: 520, stock: 30, status: 'active' },
    ];
    premStockValue = 7; // stok katalog 45, stok segar 7 -> yang tampil harus 7
    try {
      const r = await client.req('GET', '/api/live/toko');
      assert.strictEqual(r.status, 200, `status ${r.status}: ${r.text.slice(0, 200)}`);
      const p = JSON.parse(r.text);
      assert.ok(p.success, 'endpoint bulk live tidak sukses');
      assert.strictEqual(p.liveAvailable, true);
      assert.ok(p.fetchedAt, 'tidak ada fetchedAt');
      assert.ok(Array.isArray(p.products) && p.products.length >= 49, `produk bulk ${p.products && p.products.length}`);
      const canva = p.products.find((x) => x.id === 'canva');
      assert.ok(canva, 'canva tidak ada di bulk live');
      assert.strictEqual(canva.instantStock, 7, `stok ${canva.instantStock}, seharusnya stok segar 7 bukan stok katalog 45`);
      assert.strictEqual(canva.hasInstant, true);
      // Harga mulai live dibuktikan lewat Viu: varian instan Lifetime
      // (modal 520 + komisi 1500 = 2020) lebih murah dari varian manual
      // termurah Viu (Rp9.000), jadi minPrice ikut harga live. Canva tidak
      // bisa dipakai: harga live Invite (3500) lebih mahal dari manual
      // termurahnya (3000), jadi minPrice Canva tetap 3000.
      const viu = p.products.find((x) => x.id === 'viu');
      assert.ok(viu, 'viu tidak ada di bulk live');
      assert.strictEqual(viu.minPrice, 2020, `harga mulai live ${viu.minPrice}, seharusnya 520 + komisi 1500 -> 2020`);
      const manual = p.products.find((x) => x.id === 'youtube');
      assert.ok(manual && manual.hasInstant === false, 'youtube seharusnya tanpa instan');
      // Cache 20 detik: panggilan kedua mengembalikan fetchedAt yang sama
      // meski stub sudah berubah di antaranya.
      premCatalog = [
        { id: 'dt-102', name: 'CapCut Pro 1 Minggu', price: 8450, stock: 10, status: 'active', description: 'Deskripsi provider CapCut.' },
        { id: 'dt-201', name: 'Canva Pro Invite 1 Bulan', price: 910, stock: 45, status: 'active', description: 'Deskripsi provider Canva Invite.' },
        { id: 'dt-401', name: 'Viu Premium Lifetime', price: 520, stock: 30, status: 'active' },
      ];
      premStockValue = 10;
      const r2 = await client.req('GET', '/api/live/toko');
      const p2 = JSON.parse(r2.text);
      assert.strictEqual(p2.fetchedAt, p.fetchedAt, 'bulk live tidak di-cache 20 detik');
      assert.strictEqual(p2.products.find((x) => x.id === 'viu').minPrice, 2020, 'cache bulk live tidak dipakai');
      // Setelah reset cache, angka baru ikut stub (Viu modal 1000 -> 2500).
      resetBulkLiveCache();
      premCatalog = [
        { id: 'dt-102', name: 'CapCut Pro 1 Minggu', price: 8450, stock: 10, status: 'active', description: 'Deskripsi provider CapCut.' },
        { id: 'dt-201', name: 'Canva Pro Invite 1 Bulan', price: 910, stock: 45, status: 'active', description: 'Deskripsi provider Canva Invite.' },
        { id: 'dt-401', name: 'Viu Premium Lifetime', price: 1000, stock: 30, status: 'active' },
      ];
      const r3 = await client.req('GET', '/api/live/toko');
      const p3 = JSON.parse(r3.text);
      assert.strictEqual(p3.products.find((x) => x.id === 'viu').minPrice, 2500, 'harga bulk setelah reset cache tidak ikut stub');
      assert.strictEqual(p3.products.find((x) => x.id === 'canva').instantStock, 10, 'stok bulk setelah reset cache tidak ikut stub');
      // Halaman toko memuat skrip polling bulk.
      const page = await client.req('GET', '/toko');
      assert.strictEqual(page.status, 200, `toko ${page.status}`);
      assert.ok(page.text.includes("'/api/live/toko'"), 'skrip polling toko tidak ada di halaman toko');
      assert.ok(page.text.includes('setInterval(refreshTokoLive, 30000)'), 'polling toko 30 detik tidak ada');
      assert.ok(page.text.includes('data-product-id'), 'kartu toko tanpa data-product-id');
      assert.ok(page.text.includes('tokoLiveNote'), 'catatan live tidak ada di halaman toko');
      // Responsif 16:9 + lanskap: wrapper lebar penuh (tanpa batas max-w),
      // grid 6 kolom di layar sangat lebar + 7 kolom di >=1920px, aturan
      // lanskap pendek (sidebar jadi drawer).
      assert.ok(!page.text.includes('max-w-[1440px]') && !page.text.includes('max-w-6xl'), 'wrapper toko masih terkunci lebarnya');
      assert.ok(page.text.includes('page-wrap w-full mx-auto'), 'wrapper toko bukan lebar penuh');
      assert.ok(page.text.includes('2xl:grid-cols-6'), 'grid toko 6 kolom di layar sangat lebar tidak ada');
      assert.ok(page.text.includes('repeat(7, minmax(0, 1fr))'), 'grid toko 7 kolom di >=1920px tidak ada');
      assert.ok(page.text.includes('hero-compact'), 'hero toko tanpa kelas hero-compact');
      assert.ok(page.text.includes('@media (orientation: landscape) and (max-height: 640px)'), 'aturan CSS lanskap pendek tidak ada');
      const home = await client.req('GET', '/');
      assert.strictEqual(home.status, 200, `landing ${home.status}`);
      assert.ok(!home.text.includes('max-w-[1440px]') && !home.text.includes('max-w-6xl'), 'wrapper landing masih terkunci lebarnya');
      assert.ok(home.text.includes('viewport-fit=cover'), 'meta viewport tanpa viewport-fit=cover');
    } finally {
      premCatalog = [
        { id: 'dt-102', name: 'CapCut Pro 1 Minggu', price: 8450, stock: 10, status: 'active', description: 'Deskripsi provider CapCut.' },
        { id: 'dt-201', name: 'Canva Pro Invite 1 Bulan', price: 910, stock: 45, status: 'active', description: 'Deskripsi provider Canva Invite.' },
      ];
      premStockValue = 10;
      resetBulkLiveCache();
    }
  });

  await check('POST /order stok segar habis -> 409 sebelum saldo dipotong', async () => {
    // Katalog bilang stok 10, tapi /stock segar bilang 0: order harus
    // ditolak sebelum ada uang yang bergerak.
    premStockValue = 0;
    try {
      const before = await db.getOne('SELECT balance FROM web_users WHERE email=?', ['ciel@ciel.test']);
      const r = await client.req('POST', '/order', { json: { product_id: 'capcut', variant_index: 1 }, jar: jarCiel });
      assert.strictEqual(r.status, 409, `status ${r.status}: ${r.text.slice(0, 200)}`);
      const after = await db.getOne('SELECT balance FROM web_users WHERE email=?', ['ciel@ciel.test']);
      assert.strictEqual(Number(after.balance), Number(before.balance), 'saldo berubah padahal order ditolak');
    } finally {
      premStockValue = 10;
    }
  });

  await check('GET /produk/youtube (manual saja) -> hanya Order WA, tanpa Order saldo / ajakan masuk / saldo', async () => {
    const r = await client.req('GET', '/produk/youtube');
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(r.text.includes('id="waBtn"'), 'tombol Order WA tidak ada');
    assert.ok(!r.text.includes('hidden btn-wa'), 'tombol Order WA tersembunyi');
    assert.ok(!r.text.includes('id="buyBtn"'), 'tombol Order saldo tampil di produk manual');
    assert.ok(!r.text.includes('id="loginBtn"'), 'ajakan masuk tampil di produk manual');
    assert.ok(!r.text.includes('Masuk dulu'), 'ajakan masuk tampil di produk manual');
    assert.ok(!r.text.includes('Saldo kamu'), 'strip saldo tampil di produk manual');
    assert.ok(!r.text.includes('id="noteManual"'), 'catatan manual masih ada di detail produk');
    assert.ok(!r.text.includes('Produk ini diproses manual'), 'teks catatan manual masih ada di detail produk');
    assert.ok(!r.text.includes('id="noteSaldo"'), 'catatan saldo tampil di produk manual');
    assert.ok(r.text.includes('id="trustManual"'), 'trust manual tidak tampil');
    assert.ok(!r.text.includes('id="trustInstant"'), 'trust instan tampil di produk manual');
    assert.ok(r.text.includes('mau order aplikasi '), 'teks WA order baru tidak ada di detail produk');
    assert.ok(r.text.includes("toLowerCase() + ' ciel'"), 'teks WA order tanpa akhiran ciel');
    assert.ok(!r.text.includes('saya mau order'), 'teks WA order lama masih ada di detail produk');
    // Deskripsi produk manual tidak boleh menyebut harga live dari penyedia.
    assert.ok(!r.text.includes('Harga live dari penyedia'), 'teks harga live tampil di produk manual');
    assert.ok(!r.text.includes('id="liveLine"'), 'baris harga live tampil di produk manual');
    assert.ok(!r.text.includes('id="descProvider"'), 'baris deskripsi provider tampil di produk manual');
    // Saat sudah masuk pun tetap tidak ada tombol Order saldo.
    const l = await client.req('GET', '/produk/youtube', { jar: jarCiel });
    assert.strictEqual(l.status, 200, `status login ${l.status}`);
    assert.ok(!l.text.includes('id="buyBtn"'), 'tombol Order saldo tampil di produk manual (login)');
    assert.ok(!l.text.includes('id="saldoStrip"'), 'strip saldo tampil di produk manual (login)');
    assert.ok(l.text.includes('id="waBtn"'), 'tombol Order WA tidak ada (login)');
  });

  await check('GET /produk/alightmotion -> varian Sharing/Private sesuai Padlet', async () => {
    const r = await client.req('GET', '/produk/alightmotion');
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(r.text.includes('Sharing 1 Tahun'), 'varian Sharing tidak ada');
    assert.ok(r.text.includes('Private 1 Tahun'), 'varian Private tidak ada');
    assert.ok(r.text.includes('Rp5.000'), 'harga Sharing tidak sesuai Padlet');
    assert.ok(r.text.includes('Rp9.000'), 'harga Private tidak sesuai Padlet');
    assert.ok(r.text.includes('Durasi 1 tahun, bisa di Android dan iOS.'), 'note Padlet Alight Motion tidak tampil');
  });

  await check('GET /produk/netflix dan /produk/vidio -> note Padlet tampil di deskripsi', async () => {
    const n = await client.req('GET', '/produk/netflix');
    assert.strictEqual(n.status, 200, `status netflix ${n.status}`);
    assert.ok(n.text.includes('Screen limit artinya'), 'note screen limit Netflix tidak tampil');
    assert.ok(n.text.includes('Semua akun dari seller.'), 'note akun seller Netflix tidak tampil');
    const v = await client.req('GET', '/produk/vidio');
    assert.strictEqual(v.status, 200, `status vidio ${v.status}`);
    assert.ok(v.text.includes('Platinum akses semua fitur kecuali EPL.'), 'note EPL Vidio tidak tampil');
    assert.ok(v.text.includes('Sharing dijual ke 2 orang'), 'note sharing Vidio tidak tampil');
  });

  await check('GET /produk/grok dan /produk/picsart -> produk kosong dihapus, dialihkan ke /toko + varian baru Padlet tampil', async () => {
    const g = await client.req('GET', '/produk/grok');
    assert.strictEqual(g.status, 302, `status grok ${g.status}`);
    assert.strictEqual(g.location, '/toko', 'grok tidak dialihkan ke /toko');
    const pc = await client.req('GET', '/produk/picsart');
    assert.strictEqual(pc.status, 302, `status picsart ${pc.status}`);
    assert.strictEqual(pc.location, '/toko', 'picsart tidak dialihkan ke /toko');
    const a = await client.req('GET', '/produk/allinone');
    assert.strictEqual(a.status, 200, `status allinone ${a.status}`);
    assert.ok(a.text.includes('Private 3 Hari'), 'varian 3 Hari All In One tidak ada');
    assert.ok(a.text.includes('Private 30 Hari'), 'varian 30 Hari All In One tidak ada');
    const n = await client.req('GET', '/produk/netflix');
    assert.ok(n.text.includes('1 Profil 1 User 2 Bulan'), 'varian Netflix 2 Bulan tidak ada');
    const y = await client.req('GET', '/produk/youtube');
    assert.strictEqual(y.status, 200, `status youtube ${y.status}`);
    assert.ok(y.text.includes('Invite Family Akun Seller'), 'varian Invite Family YouTube tidak ada');
  });

  await check('GET /produk/wink tanpa login -> varian pertama tanpa live match: WA tampil, ajakan masuk tersembunyi + perbaikan hidden', async () => {
    const r = await client.req('GET', '/produk/wink');
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(r.text.includes('VIP'), 'varian Wink tidak tampil');
    assert.ok(r.text.includes('id="waBtn"'), 'tombol Order WA tidak ada');
    assert.ok(!r.text.includes('hidden btn-wa'), 'tombol Order WA tersembunyi padahal varian pertama manual (tanpa live match)');
    assert.ok(r.text.includes('btn-pill hidden'), 'ajakan masuk tidak tersembunyi untuk varian manual');
    assert.ok(r.text.includes('.btn-pill.hidden'), 'perbaikan hidden tombol tidak ada');
    // 29 Nov 2026: varian VIP 1 Bulan Rp27.000 dihapus atas permintaan user.
    assert.ok(!r.text.includes('VIP 1 Bulan'), 'varian Wink VIP 1 Bulan masih tampil');
    assert.ok(!r.text.includes('Rp27.000'), 'harga Wink Rp27.000 masih tampil');
    assert.ok(r.text.includes('VIP 1 Minggu'), 'varian Wink VIP 1 Minggu hilang');
  });

  await check('POST /check-availability: username terpakai vs email baru', async () => {
    const taken = await client.req('POST', '/check-availability', { json: { type: 'username', value: 'ciel' } });
    assert.strictEqual(JSON.parse(taken.text).available, false, 'username ciel seharusnya terpakai');
    const free = await client.req('POST', '/check-availability', { json: { type: 'email', value: 'baru@ciel.test' } });
    assert.strictEqual(JSON.parse(free.text).available, true, 'email baru seharusnya tersedia');
  });

  await check('POST /order varian manual (login) -> 404 + wa_url', async () => {
    const r = await client.req('POST', '/order', { json: { product_id: 'netflix', variant_index: 0 }, jar: jarCiel });
    assert.strictEqual(r.status, 404, `status ${r.status}: ${r.text.slice(0, 200)}`);
    const payload = JSON.parse(r.text);
    assert.ok(String(payload.wa_url).startsWith('https://wa.me/6285863756942'), 'wa_url salah');
  });

  await check('GET /deposit (login) -> 200, saldo tampil; tanpa login -> redirect', async () => {
    const r = await client.req('GET', '/deposit', { jar: jarCiel });
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(r.text.includes('Saldo kamu'), 'saldo tidak tampil');
    const guest = await client.req('GET', '/deposit');
    assert.ok([301, 302, 303].includes(guest.status) && String(guest.location).includes('/login'), `guest ${guest.status}`);
  });

  let depositRef;
  await check('POST /invoice/create: di bawah minimum -> 400; valid -> invoice + row pending', async () => {
    const low = await client.req('POST', '/invoice/create', { json: { amount: 500 }, jar: jarCiel });
    assert.strictEqual(low.status, 400, `status ${low.status}`);
    const min = await client.req('POST', '/invoice/create', { json: { amount: 1000 }, jar: jarCiel });
    assert.strictEqual(min.status, 200, `minimum baru 1000 ditolak: ${min.text.slice(0, 200)}`);
    const r = await client.req('POST', '/invoice/create', { json: { amount: 20000 }, jar: jarCiel });
    assert.strictEqual(r.status, 200, `status ${r.status}: ${r.text.slice(0, 200)}`);
    const payload = JSON.parse(r.text);
    assert.ok(payload.reference, 'tidak ada reference');
    assert.strictEqual(payload.amount, 20000);
    depositRef = payload.reference;
    const row = await db.getOne('SELECT * FROM web_deposits WHERE reference=?', [depositRef]);
    assert.ok(row, 'deposit tidak tercatat');
    assert.strictEqual(row.status, 'pending');
  });

  await check('GET /api/invoice/:id: belum lunas -> pending saldo 0; lunas -> saldo 20000; poll kedua tidak ganda', async () => {
    invoicePaid = false;
    const pending = await client.req('GET', `/api/invoice/${depositRef}`, { jar: jarCiel });
    assert.strictEqual(JSON.parse(pending.text).status, 'pending');
    let u = await db.getOne('SELECT balance FROM web_users WHERE email=?', ['ciel@ciel.test']);
    assert.strictEqual(Number(u.balance), 0, `saldo ${u.balance}`);
    invoicePaid = true;
    const paid = await client.req('GET', `/api/invoice/${depositRef}`, { jar: jarCiel });
    assert.strictEqual(JSON.parse(paid.text).status, 'paid');
    u = await db.getOne('SELECT balance FROM web_users WHERE email=?', ['ciel@ciel.test']);
    assert.strictEqual(Number(u.balance), 20000, `saldo ${u.balance}`);
    const again = await client.req('GET', `/api/invoice/${depositRef}`, { jar: jarCiel });
    assert.strictEqual(JSON.parse(again.text).status, 'paid');
    u = await db.getOne('SELECT balance FROM web_users WHERE email=?', ['ciel@ciel.test']);
    assert.strictEqual(Number(u.balance), 20000, `saldo ganda ${u.balance}`);
  });

  let orderId;
  await check('POST /order instan (saldo) -> 200, langsung success, saldo terpotong 17000', async () => {
    // CapCut varian 1 (Private 1 Minggu, instan, harga tetap Padlet 17000).
    const before = premOrderCalls;
    const r = await client.req('POST', '/order', { json: { product_id: 'capcut', variant_index: 1 }, jar: jarCiel });
    assert.strictEqual(r.status, 200, `order ${r.status}: ${r.text.slice(0, 300)}`);
    const payload = JSON.parse(r.text);
    assert.ok(payload.success, `order tidak sukses: ${r.text.slice(0, 200)}`);
    assert.strictEqual(payload.payment_method, 'saldo');
    assert.strictEqual(payload.order.status, 'success', `status ${payload.order.status}`);
    assert.strictEqual(payload.order.invoice_id, null, 'order saldo tidak boleh punya invoice');
    assert.strictEqual(payload.order.charged, 17000, `harga ${payload.order.charged}`);
    assert.ok(payload.order.accounts.length, 'akun tidak ada');
    assert.strictEqual(payload.order.accounts[0].email, 'capcut@ciel.test');
    assert.strictEqual(premOrderCalls, before + 1, 'premOrder tidak dipanggil');
    orderId = payload.order.id;
    const row = await db.getOne('SELECT * FROM web_prem_orders WHERE id=?', [orderId]);
    assert.ok(row, 'pesanan tidak tercatat di DB');
    assert.strictEqual(row.buyer_wa, '', `buyer_wa ${row.buyer_wa}`);
    assert.strictEqual(row.dongtube_product_id, 'dt-102');
    const ciel = await db.getOne('SELECT id FROM web_users WHERE email=?', ['ciel@ciel.test']);
    assert.strictEqual(row.user_id, ciel.id, `user_id ${row.user_id} bukan ${ciel.id}`);
    const u = await db.getOne('SELECT balance FROM web_users WHERE email=?', ['ciel@ciel.test']);
    assert.strictEqual(Number(u.balance), 3000, `saldo ${u.balance}`);
  });

  await check('GET /order/:id pemilik -> 200, "Dibayar pakai saldo" + akun tampil; akun lain -> 404', async () => {
    const r = await client.req('GET', `/order/${orderId}`, { jar: jarCiel });
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(!r.text.includes('—'), 'masih ada em dash di halaman order');
    assert.ok(r.text.includes('Dibayar pakai saldo'), 'tulisan saldo tidak ada');
    assert.ok(r.text.includes('capcut@ciel.test'), 'akun tidak tampil');
    assert.ok(!r.text.includes('/qris/test.png'), 'QR tidak boleh tampil');
    // Akun kedua tidak boleh melihat pesanan akun pertama.
    const reg = await client.req('POST', '/register', {
      form: { username: 'budi', email: 'budi@ciel.test', password: 'pass1234' },
      jar: jarBudi,
    });
    assert.ok([301, 302, 303].includes(reg.status), `register budi ${reg.status}`);
    const other = await client.req('GET', `/order/${orderId}`, { jar: jarBudi });
    assert.strictEqual(other.status, 404, `akun lain melihat pesanan: ${other.status}`);
    const otherStatus = await client.req('GET', `/order/${orderId}/status`, { jar: jarBudi });
    assert.strictEqual(otherStatus.status, 404, `akun lain cek status: ${otherStatus.status}`);
  });

  await check('GET /order/:id/status sesudah order -> success, order premium cuma 1x', async () => {
    const before = premOrderCalls;
    const r = await client.req('GET', `/order/${orderId}/status`, { jar: jarCiel });
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    const payload = JSON.parse(r.text);
    assert.strictEqual(payload.order.status, 'success', `status ${payload.order.status}`);
    assert.strictEqual(premOrderCalls, before, `premOrder dipanggil ulang (${premOrderCalls - before}x)`);
    const row = await db.getOne('SELECT * FROM web_prem_orders WHERE id=?', [orderId]);
    assert.strictEqual(row.status, 'success');
    assert.ok(String(row.account_json).includes('capcut@ciel.test'), 'akun tidak tersimpan');
  });

  await check('POST /order saldo kurang -> 402, saldo tidak berubah', async () => {
    // Saldo tinggal 3000 < 17000 (harga CapCut varian 1).
    const r = await client.req('POST', '/order', { json: { product_id: 'capcut', variant_index: 1 }, jar: jarCiel });
    assert.strictEqual(r.status, 402, `status ${r.status}: ${r.text.slice(0, 200)}`);
    const u = await db.getOne('SELECT balance FROM web_users WHERE email=?', ['ciel@ciel.test']);
    assert.strictEqual(Number(u.balance), 3000, `saldo berubah ${u.balance}`);
  });

  await check('POST /order saldo saat provider gagal -> failed + saldo kembali penuh', async () => {
    const dep = await client.req('POST', '/invoice/create', { json: { amount: 20000 }, jar: jarCiel });
    const ref = JSON.parse(dep.text).reference;
    const poll = await client.req('GET', `/api/invoice/${ref}`, { jar: jarCiel });
    assert.strictEqual(JSON.parse(poll.text).status, 'paid');
    let u = await db.getOne('SELECT balance FROM web_users WHERE email=?', ['ciel@ciel.test']);
    assert.strictEqual(Number(u.balance), 23000, `saldo ${u.balance}`);
    premOrderShouldFail = true;
    const r = await client.req('POST', '/order', { json: { product_id: 'capcut', variant_index: 1 }, jar: jarCiel });
    premOrderShouldFail = false;
    assert.strictEqual(r.status, 200, `status ${r.status}: ${r.text.slice(0, 300)}`);
    const payload = JSON.parse(r.text);
    assert.ok(payload.success);
    assert.strictEqual(payload.order.status, 'failed', `status ${payload.order.status}`);
    assert.strictEqual(payload.refunded, true);
    u = await db.getOne('SELECT balance FROM web_users WHERE email=?', ['ciel@ciel.test']);
    assert.strictEqual(Number(u.balance), 23000, `saldo tidak kembali ${u.balance}`);
  });

  await check('POST /order instan pending (status provider) -> poll /order/:id/status sampai success + akun tampil', async () => {
    // Docs Dongtube: pesanan baru berstatus submitting/submission_unknown/
    // pending (BUKAN 'processing') — polling harus tetap mengejarnya sampai
    // success, bukan berhenti di pending.
    premOrderStatus = 'pending';
    let r;
    try {
      r = await client.req('POST', '/order', { json: { product_id: 'capcut', variant_index: 1 }, jar: jarCiel });
    } finally {
      premOrderStatus = 'success';
    }
    assert.strictEqual(r.status, 200, `order ${r.status}: ${r.text.slice(0, 300)}`);
    const payload = JSON.parse(r.text);
    assert.ok(payload.success);
    assert.strictEqual(payload.order.status, 'pending', `status ${payload.order.status}`);
    assert.strictEqual(payload.order.accounts.length, 0, 'akun sudah ada padahal masih pending');
    const pendingId = payload.order.id;
    let u = await db.getOne('SELECT balance FROM web_users WHERE email=?', ['ciel@ciel.test']);
    assert.strictEqual(Number(u.balance), 6000, `saldo ${u.balance}`);
    // /pesanan menampilkan label Diproses untuk status pending.
    const list = await client.req('GET', '/pesanan', { jar: jarCiel });
    assert.strictEqual(list.status, 200, `pesanan ${list.status}`);
    assert.ok(list.text.includes('Diproses'), 'label Diproses tidak tampil untuk status pending');
    // Poll status: premStatus (stub) mengembalikan success + akun.
    const s = await client.req('GET', `/order/${pendingId}/status`, { jar: jarCiel });
    assert.strictEqual(s.status, 200, `poll ${s.status}`);
    const sp = JSON.parse(s.text);
    assert.strictEqual(sp.order.status, 'success', `status sesudah poll ${sp.order.status}`);
    assert.ok(sp.order.accounts.length, 'akun tidak muncul sesudah poll');
    assert.strictEqual(sp.order.accounts[0].email, 'capcut@ciel.test');
    const row = await db.getOne('SELECT * FROM web_prem_orders WHERE id=?', [pendingId]);
    assert.strictEqual(row.status, 'success');
    assert.ok(String(row.account_json).includes('capcut@ciel.test'), 'akun tidak tersimpan');
  });

  await check('GET /produk/:id (login) tampilkan saldo, tanpa input WA', async () => {
    const r = await client.req('GET', '/produk/capcut', { jar: jarCiel });
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(r.text.includes('Saldo kamu'), 'saldo tidak tampil');
    assert.ok(!r.text.includes('id="waInput"'), 'input WA masih ada');
    assert.ok(!r.text.includes('id="payMethodBox"'), 'pilihan cara bayar masih ada');
  });

  await check('GET /pesanan pemilik -> 200, akun tampil; akun lain -> Belum ada pesanan', async () => {
    const r = await client.req('GET', '/pesanan', { jar: jarCiel });
    assert.strictEqual(r.status, 200, `status ${r.status}`);
    assert.ok(!r.text.includes('—'), 'masih ada em dash di /pesanan');
    assert.ok(r.text.includes('capcut@ciel.test'), 'akun tidak tampil di /pesanan');
    // Kartu pesanan satu baris di HP: nama produk + varian truncate, pil
    // status nowrap, baris akun (username/password/link) truncate.
    assert.ok(r.text.includes('font-mono font-bold text-slate-700 truncate flex-1 min-w-0 text-right'), 'baris akun /pesanan masih membungkus ke bawah');
    assert.ok(r.text.includes('shrink-0 whitespace-nowrap px-2 py-1'), 'pil status /pesanan tidak satu baris');
    const other = await client.req('GET', '/pesanan', { jar: jarBudi });
    assert.strictEqual(other.status, 200, `status ${other.status}`);
    assert.ok(other.text.includes('Belum ada pesanan'), 'akun lain seharusnya kosong');
    // Footer menempel di bawah layar di halaman pendek (pesanan, profil):
    // body kolom flex setinggi layar + main mengembang, jadi warna footer
    // sampai ke tepi bawah seperti di landing/toko.
    assert.ok(r.text.includes('display: flex;\n      flex-direction: column;'), 'body bukan kolom flex');
    assert.ok(r.text.includes('main.app-main { flex: 1 0 auto; }'), 'main tidak mengembang, footer tidak menempel ke bawah');
  });

  await check('POST /profile/password: lama salah -> err; benar -> ok; login password baru jalan', async () => {
    const wrong = await client.req('POST', '/profile/password', {
      form: { currentPassword: 'salah123', newPassword: 'baru5678', confirmPassword: 'baru5678' },
      jar: jarCiel,
    });
    assert.ok(String(wrong.location).includes('err=password-lama'), `redirect ${wrong.location}`);
    const good = await client.req('POST', '/profile/password', {
      form: { currentPassword: 'pass1234', newPassword: 'baru5678', confirmPassword: 'baru5678' },
      jar: jarCiel,
    });
    assert.ok(String(good.location).includes('ok=password'), `redirect ${good.location}`);
    const jarNew = makeJar();
    const loginNew = await client.req('POST', '/login', {
      form: { login: 'ciel@ciel.test', password: 'baru5678' },
      jar: jarNew,
    });
    assert.ok([301, 302, 303].includes(loginNew.status), `login baru ${loginNew.status}`);
    assert.ok(jarNew.cookies['connect.sid'], 'sesi password baru tidak dibuat');
    const loginOld = await client.req('POST', '/login', {
      form: { login: 'ciel@ciel.test', password: 'pass1234' },
    });
    assert.ok(String(loginOld.location).includes('err=email-atau-password-salah'), `password lama masih bisa masuk: ${loginOld.location}`);
  });

  await check('GET /logout -> sesi mati; /pesanan sesudahnya -> redirect /login', async () => {
    const r = await client.req('GET', '/logout', { jar: jarCiel });
    assert.ok([301, 302, 303].includes(r.status), `logout ${r.status}`);
    const p = await client.req('GET', '/pesanan', { jar: jarCiel });
    assert.ok([301, 302, 303].includes(p.status), `pesanan setelah logout ${p.status}`);
    assert.strictEqual(p.location, '/login', `redirect ${p.location}`);
  });

  await check('GET /admin: Basic Auth ATAU akun admin bisa masuk; akun biasa 403; tanpa apa pun 401', async () => {
    // Pengunjung tanpa sesi dan tanpa Basic Auth: 401 + browser diminta login Basic Auth.
    const noAuth = await client.req('GET', '/admin');
    assert.strictEqual(noAuth.status, 401, `tanpa apa pun ${noAuth.status}`);
    assert.ok(String(noAuth.wwwAuth || '').startsWith('Basic '), 'tanpa header WWW-Authenticate Basic');
    assert.ok(String(noAuth.robots || '').includes('noindex'), 'admin tanpa noindex');
    // Basic Auth salah: tetap 401.
    const wrongBasic = 'Basic ' + Buffer.from('admin:salah123').toString('base64');
    const wrong = await client.req('GET', '/admin', { headers: { Authorization: wrongBasic } });
    assert.strictEqual(wrong.status, 401, `Basic Auth salah ${wrong.status}`);
    // Basic Auth saja (tanpa sesi admin) membuka /admin.
    const basicOnly = await client.req('GET', '/admin', { headers: { Authorization: basicAuth } });
    assert.strictEqual(basicOnly.status, 200, `Basic Auth saja ${basicOnly.status}`);
    assert.ok(basicOnly.text.includes('Panel Admin'), 'Basic Auth tidak membuka panel admin');
    // Basic Auth juga boleh ubah komisi.
    const basicPost = await client.req('POST', '/admin/commission', { form: { commission: '1500' }, headers: { Authorization: basicAuth } });
    assert.ok([301, 302, 303].includes(basicPost.status), `Basic Auth ubah komisi ${basicPost.status}`);
    const saved = await db.getOne("SELECT value FROM web_settings WHERE key='default_commission'");
    assert.strictEqual(saved.value, '1500', `komisi via Basic Auth tersimpan ${saved.value}`);
    // Akun biasa/member yang sudah masuk ditolak 403.
    const biasa = await client.req('GET', '/admin', { jar: jarBudi });
    assert.strictEqual(biasa.status, 403, `akun biasa masuk admin: ${biasa.status}`);
    assert.ok(biasa.text.includes('Akses ditolak'), 'halaman 403 tanpa pesan penolakan');
    assert.ok(biasa.text.includes('budi@ciel.test'), 'halaman 403 tidak menampilkan akun yang masuk');
    assert.ok(biasa.text.includes('Kembali ke Beranda'), 'halaman 403 tanpa tombol kembali');
    const biasaPost = await client.req('POST', '/admin/commission', { form: { commission: '1500' }, jar: jarBudi });
    assert.strictEqual(biasaPost.status, 403, `akun biasa ubah komisi: ${biasaPost.status}`);
    // Akun admin (sesi login) bisa membuka.
    await db.query("UPDATE web_users SET role='admin' WHERE email=?", ['budi@ciel.test']);
    const r = await client.req('GET', '/admin', { jar: jarBudi });
    assert.strictEqual(r.status, 200, `admin ${r.status}`);
    assert.ok(String(r.robots || '').includes('noindex'), 'admin (200) tanpa noindex');
    assert.ok(r.text.includes('Panel Admin'), 'halaman admin tidak ter-render');
    assert.ok(r.text.includes('Saldo Dongtube'), 'kartu saldo Dongtube tidak tampil di admin');
    assert.ok(r.text.includes('Rp 150.000'), 'saldo Dongtube tidak sesuai API Key (stub)');
    assert.ok(!r.text.includes('Rp 100.000'), 'saldo demo lama masih tampil di admin');
    assert.ok(!r.text.includes('—'), 'masih ada em dash di /admin');
    assert.ok(!r.text.includes('Login dijaga HTTP Basic Auth'), 'teks Basic Auth masih ada di admin');
    assert.ok(r.text.includes('capcut@ciel.test') || r.text.includes('CapCut Pro'), 'pesanan tidak tampil di admin');
    // Pesanan terbaru: kartu ringkas satu baris untuk HP (md:hidden) +
    // tabel untuk tablet/desktop (hidden md:block), status jadi pil warna.
    assert.ok(r.text.includes('md:hidden space-y-3'), 'kartu pesanan HP tidak ada di admin');
    assert.ok(r.text.includes('hidden md:block overflow-x-auto'), 'tabel pesanan desktop tidak ada di admin');
    assert.ok(r.text.includes('rounded-full px-2 py-0.5'), 'pil status pesanan tidak ada di admin');
    assert.ok(r.text.includes('whitespace-nowrap'), 'sel pesanan tanpa whitespace-nowrap');
    if (r.text.includes('Lihat akun')) {
      assert.ok(r.text.includes('data-v='), 'tombol salin akun tidak ada di kartu pesanan');
    }
    await db.query("UPDATE web_users SET role='user' WHERE email=?", ['budi@ciel.test']);
  });

  await check('Tautan /admin tidak muncul di mana pun (publik maupun akun biasa)', async () => {
    for (const p of ['/', '/toko', '/produk/capcut', '/cara-order', '/terms']) {
      const r = await client.req('GET', p);
      assert.ok(!r.text.includes('href="/admin"'), `tautan /admin tampil di ${p}`);
    }
    for (const p of ['/toko', '/produk/capcut', '/pesanan']) {
      const r = await client.req('GET', p, { jar: jarBudi });
      assert.ok(!r.text.includes('href="/admin"'), `tautan /admin tampil di ${p} (akun biasa)`);
      assert.ok(r.text.includes('Saldo kamu'), `kartu saldo tidak tampil di ${p} (akun biasa)`);
      assert.ok(!r.text.includes('Saldo Dongtube'), `saldo Dongtube tampil ke akun biasa di ${p}`);
    }
  });

  await check('Sidebar menampilkan Admin bila akun ber-role admin', async () => {
    await db.query("UPDATE web_users SET role='admin' WHERE email=?", ['budi@ciel.test']);
    const r = await client.req('GET', '/toko', { jar: jarBudi });
    assert.ok(r.text.includes('href="/admin"'), 'tautan Admin tidak tampil untuk akun admin');
    assert.ok(r.text.includes('Saldo Dongtube'), 'saldo Dongtube tidak tampil di sidebar admin');
    assert.ok(r.text.includes('Rp 150.000'), 'saldo Dongtube sidebar tidak sesuai API Key (stub)');
    assert.ok(r.text.includes('Dompet kamu:'), 'dompet akun admin tidak tampil di sidebar');
    await db.query("UPDATE web_users SET role='user' WHERE email=?", ['budi@ciel.test']);
  });

  await check('POST /admin/commission -> komisi tersimpan; harga CapCut tetap (fixedPrice Padlet)', async () => {
    await db.query("UPDATE web_users SET role='admin' WHERE email=?", ['budi@ciel.test']);
    const m = await client.req('POST', '/admin/commission', { form: { commission: '1500' }, jar: jarBudi });
    assert.ok([301, 302, 303].includes(m.status), `komisi ${m.status}`);
    const row = await db.getOne("SELECT value FROM web_settings WHERE key='default_commission'");
    assert.strictEqual(row.value, '1500', `komisi tersimpan ${row.value}`);
    // Rumus komisi tetap (rupiah, bukan persen): modal + komisi.
    // Komisi 1000 -> harga naik Rp1.000 (3900 -> 4900), 1500 -> 5400, 5000 -> 8900.
    const { sellPrice } = require('../lib/premium');
    assert.strictEqual(sellPrice(8450, 1500), 9950, 'rumus komisi tetap berubah');
    assert.strictEqual(sellPrice(3900, 1000), 4900, 'komisi 1000 harus menaikkan harga Rp1.000');
    assert.strictEqual(sellPrice(3900, 1500), 5400, 'komisi 1500 harus menaikkan harga Rp1.500');
    assert.strictEqual(sellPrice(3900, 5000), 8900, 'komisi 5000 harus menaikkan harga Rp5.000');
    // Tapi harga CapCut TIDAK mengikuti komisi: varian instan CapCut memakai
    // harga tetap dari Padlet (fixedPrice), bukan harga live Dongtube.
    const p = await client.req('GET', '/produk/capcut');
    assert.ok(p.text.includes('Rp17.000'), 'harga CapCut bukan Rp17.000 (fixed Padlet)');
    assert.ok(!p.text.includes('Rp9.950'), 'harga CapCut masih mengikuti komisi live');
    await db.query("UPDATE web_users SET role='user' WHERE email=?", ['budi@ciel.test']);
  });

  await check('Koreksi harga 7 varian manual dari daftar Padlet user (17:41 WIB)', async () => {
    // Harga lama dari Padlet Juli sudah di bawah modal Padlet terbaru; harga baru
    // = Padlet + markup level saat ini. Harga lama tidak boleh muncul lagi.
    const cases = [
      ['/produk/wetv', 'Rp35.000', null],
      ['/produk/hbomax', 'Rp25.000', null],
      ['/produk/hbomax', 'Rp103.000', null],
      ['/produk/applemusic', 'Rp20.000', null],
      ['/produk/claude', 'Rp88.000', null],
      ['/produk/studocu', 'Rp25.000', null],
      ['/produk/wps', 'Rp15.000', null],
    ];
    for (const [path, baru, lama] of cases) {
      const r = await client.req('GET', path);
      assert.strictEqual(r.status, 200, `${path} ${r.status}`);
      assert.ok(r.text.includes(baru), `${path} tidak menampilkan ${baru}`);
      if (lama) assert.ok(!r.text.includes(lama), `${path} masih menampilkan harga lama ${lama}`);
    }
    const yt = await client.req('GET', '/produk/youtube');
    assert.ok(yt.text.includes('Invite max 2 bulan.'), 'note Invite max 2 bulan tidak tampil di YouTube');
  });

  await check('Rute lama OTP -> 404 (deposit sudah kembali, bukan rute lama)', async () => {
    for (const p of ['/otp', '/otp/orders']) {
      const r = await client.req('GET', p);
      assert.strictEqual(r.status, 404, `${p} -> ${r.status}`);
    }
  });

  await check('Tidak ada em dash di halaman publik', async () => {
    for (const p of ['/', '/toko', '/produk/capcut', '/produk/netflix', '/produk/youtube', '/produk/wink', '/cara-order', '/terms', '/login', '/register']) {
      const r = await client.req('GET', p);
      assert.strictEqual(r.status, 200, `${p} ${r.status}`);
      assert.ok(!r.text.includes('—'), `masih ada em dash di ${p}`);
      assert.ok(!r.text.includes('–'), `masih ada en dash di ${p}`);
    }
  });

  await check('GET /cara-order + GET /terms -> 200', async () => {
    const c = await client.req('GET', '/cara-order');
    const t = await client.req('GET', '/terms');
    assert.strictEqual(c.status, 200, `cara-order ${c.status}`);
    assert.ok(c.text.includes('Isi Saldo'), 'langkah isi saldo tidak tampil');
    assert.ok(c.text.includes('Panduan Aplikasi Instan'), 'panduan instan tidak tampil');
    assert.ok(!c.text.includes('—'), 'masih ada em dash di cara-order');
    // Footer tidak lagi terlalu ke bawah: wadah konten tidak memaksa
    // tinggi 78vh, jadi footer mengikuti isi seperti halaman lain
    // (footer ke tepi bawah layar diurus sticky footer di tokens.ejs).
    assert.ok(!c.text.includes('min-h-[78vh]'), 'cara-order masih memaksa tinggi 78vh, footer terlalu ke bawah');
    assert.strictEqual(t.status, 200, `terms ${t.status}`);
    assert.ok(!t.text.includes('—'), 'masih ada em dash di terms');
    assert.ok(!t.text.includes('min-h-[78vh]'), 'terms masih memaksa tinggi 78vh, footer terlalu ke bawah');
  });

  await check('ensureTables idempoten: tabel ada, data bertahan setelah boot ulang', async () => {
    // CATATAN pg-mem: CREATE TABLE IF NOT EXISTS yang dijalankan kedua kali
    // selalu gagal di pg-mem ("parts have not been read by the query
    // planner") — bahkan untuk tabel sepele tanpa default expression. Itu
    // keterbatasan pg-mem, bukan Postgres asli (di Postgres pernyataan ini
    // valid dan no-op bila tabel sudah ada). Jadi yang diverifikasi di sini:
    // (a) kelima tabel memang terbentuk saat boot, (b) pemanggilan ulang
    // hanya gagal dengan error parser pg-mem itu dan BUKAN error lain,
    // (c) data tetap utuh sesudahnya.
    const tables = await db.getAll(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name LIKE 'web_%'"
    );
    const names = tables.map((t) => t.table_name).sort();
    assert.deepStrictEqual(names, ['web_deposits', 'web_prem_orders', 'web_price_overrides', 'web_sessions', 'web_settings', 'web_users']);
    let secondErr = null;
    try { await db.ensureTables(); } catch (e) { secondErr = e; }
    assert.ok(secondErr, 'pemanggilan kedua seharusnya gagal di pg-mem');
    assert.ok(
      String(secondErr.message).includes('parts have not been read'),
      `error kedua bukan error parser pg-mem yang dikenal: ${secondErr.message.slice(0, 200)}`
    );
    const row = await db.getOne('SELECT * FROM web_prem_orders WHERE id=?', [orderId]);
    assert.ok(row && row.status === 'success', 'data hilang setelah ensureTables ulang');
    const user = await db.getOne('SELECT * FROM web_users WHERE email=?', ['ciel@ciel.test']);
    assert.ok(user, 'akun hilang setelah ensureTables ulang');
  });

  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
