/* Logika toko aplikasi premium Ciel Store.
   Harga jual = modal Dongtube + komisi tetap (rupiah, default Rp2.000,
   diatur admin lewat pengaturan toko). Komisi 1000 berarti harga naik
   Rp1.000, komisi 1500 berarti naik Rp1.500, komisi 5000 berarti naik
   Rp5.000. Berlaku sama untuk SEMUA produk instan: setiap produk yang
   terjual, admin untung sebesar komisi ini. Bukan persen, tanpa pembulatan.
   Varian instan di katalog toko dicocokkan ke produk Dongtube live berdasarkan
   nama + durasi; yang tidak cocok dianggap manual (order lewat WhatsApp). */
const pay2 = require('./pay2');
const { PRODUCTS } = require('./products');

/* Modal 3900 + komisi 1500 -> 5400; +1000 -> 4900; +5000 -> 8900.
   Modal 8450 + 1500 -> 9950; 21450 + 1500 -> 22950; 910 + 1500 -> 2410;
   520 + 1500 -> 2020; 494 + 1500 -> 1994. */
function sellPrice(cost, commissionRp) {
  const c = Number(cost) || 0;
  if (c <= 0) return 0;
  const fee = Math.max(0, Math.floor(Number(commissionRp) || 0));
  return Math.round(c) + fee;
}

/* Kata kunci nama per produk toko (huruf kecil, tanpa spasi). */
const MATCH_KEYWORDS = {
  wink: ['wink'],
  meitu: ['meitu'],
  capcut: ['capcut'],
  spotify: ['spotify'],
  canva: ['canva'],
  viu: ['viu'],
  alightmotion: ['alight'],
  primevideo: ['prime'],
  vidio: ['vidio'],
  wetv: ['wetv'],
  iqiyi: ['iqiyi'],
  hmavpn: ['hma'],
  avira: ['avira'],
};

/* Kata kunci durasi dari label varian (huruf kecil). */
const DURATION_KEYWORDS = [
  ['3-7 hari', ['3-7', '3–7']],
  ['3–7 hari', ['3-7', '3–7']],
  ['1 minggu', ['minggu', 'week', '7 hari']],
  ['1 bulan', ['bulan', 'month', '30 hari']],
  ['3 bulan', ['3 bulan', 'bulan', 'month', '90 hari']],
  ['1 tahun', ['tahun', 'year', '12 bulan']],
  ['lifetime', ['lifetime']],
  ['invite', ['invite']],
];

function durationKeywords(label) {
  const l = String(label || '').toLowerCase();
  const out = [];
  for (const [key, words] of DURATION_KEYWORDS) {
    if (l.includes(key)) out.push(...words);
  }
  return out;
}

/* Kata kunci pembeda lain dari label varian (frasa, huruf kecil). 'no garansi'
   dicek sebagai frasa utuh supaya varian "No Garansi" tidak tertukar dengan
   produk "Bergaransi" (keduanya mengandung kata "garansi"). */
const EXTRA_KEYWORDS = [
  'no garansi', 'bergaransi', 'invite', 'head', 'owner', 'mobile',
  'vip', 'premium', 'prime', 'pro', 'private', 'sharing',
];

function extraKeywords(label) {
  const l = String(label || '').toLowerCase();
  return EXTRA_KEYWORDS.filter((k) => l.includes(k));
}

function norm(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/* Cocokkan satu varian instan ke katalog live Dongtube. Nama produk Dongtube
   (huruf kecil, tanpa tanda baca) harus mengandung kata kunci nama produk
   toko DAN (kata kunci durasi dari label varian ATAU kata kunci pembeda
   lain). Syarat kedua tidak selalu bisa berupa durasi: sebagian nama produk
   Dongtube tidak memuat durasi sama sekali (mis. "Spotify Premium
   Bergaransi" — pembedanya "bergaransi", bukan "1 bulan"), jadi pembeda
   label ikut dihitung. Bila beberapa produk cocok, yang paling banyak kata
   kuncinya menang. */
function matchVariant(product, variantIndex, liveCatalog, commission) {
  if (!product || !Array.isArray(product.variants)) return null;
  const variant = product.variants[variantIndex];
  if (!variant || !variant.instant) return null;
  const keywords = MATCH_KEYWORDS[product.id];
  if (!keywords || !keywords.length) return null;
  const durs = durationKeywords(variant.label);
  const extras = extraKeywords(variant.label);
  if (!durs.length && !extras.length) return null;
  const list = Array.isArray(liveCatalog) ? liveCatalog : [];
  let best = null;
  let bestScore = 0;
  for (const item of list) {
    const name = norm(item.name);
    if (!name) continue;
    const nameHits = keywords.filter((k) => name.includes(norm(k))).length;
    if (!nameHits) continue;
    const durHits = durs.filter((d) => name.includes(norm(d))).length;
    const extraHits = extras.filter((x) => name.includes(norm(x))).length;
    if (!durHits && !extraHits) continue;
    const score = nameHits * 10 + durHits * 2 + extraHits;
    if (score > bestScore) { bestScore = score; best = item; }
  }
  if (!best) return null;
  const cost = Number(best.price) || 0;
  return {
    dongtubeId: String(best.id),
    dongtubeName: String(best.name || ''),
    cost,
    // Varian fixedPrice memakai harga katalog (dari Padlet), bukan harga
    // live Dongtube + komisi. Pencocokan tetap dipakai untuk stok dan
    // pengiriman instan; hanya harga jualnya yang tetap.
    livePrice: variant.fixedPrice ? Number(variant.price) : sellPrice(cost, commission),
    liveStock: Number(best.stock) || 0,
    available: (Number(best.stock) || 0) > 0,
    // Deskripsi dari provider (docs: field description di katalog
    // premium), dipakai halaman produk untuk varian instan bila ada;
    // kosong berarti pakai deskripsi manual dari katalog toko.
    liveDescription: String(best.description || '').trim(),
    /* Asal angka, supaya pemanggil dan halaman tahu mana yang live:
       priceSource 'live' = modal Dongtube + komisi saat ini, 'fixed' =
       harga Padlet (CapCut); stockSource 'catalog' = stok dari katalog
       (maks. 15 detik lalu), 'fresh' = stok segar dari /stock/{id}. */
    priceSource: variant.fixedPrice ? 'fixed' : 'live',
    stockSource: 'catalog',
  };
}

async function fetchLiveCatalog(opts) {
  const fresh = Boolean(opts && opts.fresh);
  const data = fresh && typeof pay2.premProductsFresh === 'function'
    ? await pay2.premProductsFresh()
    : await pay2.premProducts();
  const list = (data && (data.products || data.data)) || [];
  return Array.isArray(list) ? list : [];
}

/* Stok segar satu produk Dongtube (GET /api/prem/stock/{id}, docs: segar
   tiap permintaan, tanpa cache katalog). Mengembalikan angka stok, atau
   null bila provider tidak terjangkau — pemanggil TIDAK boleh mengarang
   angka pengganti; ia memakai stok katalog dan mengandalkan jaring
   pengaman refund bila order ternyata gagal di provider. */
async function fetchFreshStock(dongtubeId) {
  if (!dongtubeId) return null;
  try {
    const data = await pay2.premStock(dongtubeId);
    const n = Number(data && data.stock);
    return Number.isFinite(n) ? n : null;
  } catch (e) {
    return null;
  }
}

/* Timpa stok katalog tiap varian instan yang cocok dengan stok segar dari
   /stock/{id} (paralel, gagal per produk tidak menggagalkan yang lain).
   Dipakai endpoint polling halaman produk dan — sebelum saldo dipotong —
   tidak dipakai di sini, melainkan di placeOrder (server.js). */
async function refreshLiveStock(products) {
  const jobs = [];
  for (const p of products || []) {
    for (const v of p.variants || []) {
      if (v && v.instant && v.match && v.match.dongtubeId) {
        jobs.push(fetchFreshStock(v.match.dongtubeId).then((stock) => {
          if (stock === null) return;
          v.match.liveStock = stock;
          v.match.available = stock > 0;
          v.match.stockSource = 'fresh';
        }));
      }
    }
  }
  await Promise.all(jobs);
  return products;
}

/* Harga/stok efektif satu varian: instan yang cocok = angka live,
   sisanya = harga/stok statis di lib/products.js (fallback bila Dongtube
   tidak terjangkau). Inilah yang dipakai halaman dan order. */
function effectivePrice(variant) {
  if (!variant) return 0;
  return Number(variant.match ? variant.match.livePrice : variant.price) || 0;
}
function effectiveStock(variant) {
  if (!variant) return 0;
  if (!variant.instant) return 0;
  return Number(variant.match ? variant.match.liveStock : variant.stock) || 0;
}
function liveMinPrice(product) {
  if (!product || !Array.isArray(product.variants) || !product.variants.length) return 0;
  return Math.min(...product.variants.map((v) => effectivePrice(v)));
}

/* Terapkan override harga varian manual dari panel admin (tabel
   web_price_overrides). Varian instan TIDAK pernah ditimpa: harganya selalu
   dari modal Dongtube + komisi (atau fixedPrice), supaya harga manual dan
   instan tidak tercampur. Bentuk: { product_id: { [variantIndex]: price } }. */
function applyManualOverrides(products, overrides) {
  if (!overrides || typeof overrides !== 'object') return products;
  return products.map((p) => ({
    ...p,
    variants: p.variants.map((v, i) => {
      if (v.instant) return v;
      const o = overrides[p.id] && Number(overrides[p.id][i]);
      return o && o > 0 ? { ...v, price: o } : v;
    }),
  }));
}

/* Katalog toko (49 produk) dengan tiap varian instan dianotasi hasil
   pencocokan live: {dongtubeId, livePrice, liveStock, available} atau null.
   opts.fresh = true melewati cache katalog 15 detik (dipakai saat order
   dan polling halaman produk). Bila API premium tidak terjangkau,
   kembalikan katalog statis apa adanya (live: false) supaya halaman toko
   tetap tampil dengan harga/stok katalog. */
async function loadPremiumCatalog(commission, overrides, opts) {
  let live = [];
  let liveAvailable = false;
  try {
    live = await fetchLiveCatalog(opts);
    liveAvailable = true;
  } catch (e) {
    live = [];
    liveAvailable = false;
  }
  const products = applyManualOverrides(PRODUCTS.map((p) => ({
    ...p,
    variants: p.variants.map((v, i) => ({
      ...v,
      match: v.instant ? matchVariant(p, i, live, commission) : null,
    })),
  })));
  return { products, liveAvailable, fetchedAt: new Date().toISOString() };
}

/* Katalog + stok segar SEMUA produk untuk polling halaman toko
   (/api/live/toko): satu putaran katalog segar + /stock per varian
   instan (17 panggilan). Hasilnya di-cache singkat (default 20 detik)
   dan dipakai bersama semua pengunjung, supaya polling toko tidak
   membanjiri batas 120/menit/IP Dongtube: paling banyak 3 putaran/menit
   (~54 panggilan/menit). Panggilan yang datang saat putaran sedang
   berjalan ikut menunggu promise yang sama, bukan memulai putaran baru.
   Tes memakai resetBulkLiveCache() supaya perubahan stub langsung
   terlihat tanpa menunggu cache habis. */
let bulkLiveCache = { at: 0, promise: null, data: null };
const BULK_LIVE_TTL_MS = 20000;
async function loadBulkLive(commission, overrides, opts) {
  const ttlMs = opts && Number(opts.stockTtlMs) >= 0 ? Number(opts.stockTtlMs) : BULK_LIVE_TTL_MS;
  const now = Date.now();
  if (bulkLiveCache.data && now - bulkLiveCache.at < ttlMs) return bulkLiveCache.data;
  if (bulkLiveCache.promise) return bulkLiveCache.promise;
  bulkLiveCache.promise = (async () => {
    const catalog = await loadPremiumCatalog(commission, overrides, { fresh: true });
    await refreshLiveStock(catalog.products);
    const data = { products: catalog.products, liveAvailable: catalog.liveAvailable, fetchedAt: catalog.fetchedAt };
    bulkLiveCache = { at: Date.now(), promise: null, data };
    return data;
  })();
  try {
    return await bulkLiveCache.promise;
  } catch (e) {
    bulkLiveCache.promise = null;
    throw e;
  }
}
function resetBulkLiveCache() { bulkLiveCache = { at: 0, promise: null, data: null }; }

module.exports = { sellPrice, MATCH_KEYWORDS, matchVariant, loadPremiumCatalog, fetchLiveCatalog, fetchFreshStock, refreshLiveStock, effectivePrice, effectiveStock, liveMinPrice, applyManualOverrides, loadBulkLive, resetBulkLiveCache };
