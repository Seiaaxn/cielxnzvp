/* Logika toko aplikasi premium Ciel Store.
   Harga jual = modal Dongtube + markup (default 30%, diatur admin lewat
   pengaturan toko), dibulatkan KE ATAS ke Rp500 terdekat.
   Varian instan di katalog toko dicocokkan ke produk Dongtube live berdasarkan
   nama + durasi; yang tidak cocok dianggap manual (order lewat WhatsApp). */
const pay2 = require('./pay2');
const { PRODUCTS } = require('./products');

/* Modal 3900 -> 5500; 8450 -> 11000; 21450 -> 28000; 910 -> 1500; 520 -> 1000; 494 -> 1000
   (dengan markup 30%). */
function sellPrice(cost, markup) {
  const c = Number(cost) || 0;
  if (c <= 0) return 0;
  const m = Math.max(0, Number(markup) || 0);
  return Math.ceil((c * (1 + m / 100)) / 500) * 500;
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
function matchVariant(product, variantIndex, liveCatalog, markup) {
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
    // live Dongtube + markup. Pencocokan tetap dipakai untuk stok dan
    // pengiriman instan; hanya harga jualnya yang tetap.
    livePrice: variant.fixedPrice ? Number(variant.price) : sellPrice(cost, markup),
    liveStock: Number(best.stock) || 0,
    available: (Number(best.stock) || 0) > 0,
  };
}

async function fetchLiveCatalog() {
  const data = await pay2.premProducts();
  const list = (data && (data.products || data.data)) || [];
  return Array.isArray(list) ? list : [];
}

/* Katalog toko (49 produk) dengan tiap varian instan dianotasi hasil
   pencocokan live: {dongtubeId, livePrice, liveStock, available} atau null.
   Bila API premium tidak terjangkau, kembalikan katalog statis apa adanya
   (live: false) supaya halaman toko tetap tampil dengan harga/stok katalog. */
async function loadPremiumCatalog(markup) {
  let live = [];
  let liveAvailable = false;
  try {
    live = await fetchLiveCatalog();
    liveAvailable = true;
  } catch (e) {
    live = [];
    liveAvailable = false;
  }
  const products = PRODUCTS.map((p) => ({
    ...p,
    variants: p.variants.map((v, i) => ({
      ...v,
      match: v.instant ? matchVariant(p, i, live, markup) : null,
    })),
  }));
  return { products, liveAvailable };
}

module.exports = { sellPrice, MATCH_KEYWORDS, matchVariant, loadPremiumCatalog, fetchLiveCatalog };
