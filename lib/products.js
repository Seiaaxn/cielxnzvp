/* Katalog aplikasi premium Ciel Store.
   Harga jual FINAL (pricelist Padlet + markup) jangan dihitung ulang di sini.
   29 Nov 2026: semua varian manual naik Rp2.000 (harga <= Rp10.000) /
   Rp5.000 (harga > Rp10.000). 29 Nov 2026 (16:35 WIB): semua varian
   manual naik lagi Rp3.000 (harga <= Rp10.000) / Rp5.000 (harga >
   Rp10.000). Varian instan tidak berubah (harga live dari
   Dongtube + markup).
   29 Nov 2026: 13 produk (Alight Motion, Bstation, Camscanner, Grammarly,
   HMA VPN, iQIYI, Quillbot, RCTI+, Scribd, Surfshark, Vidio, Vision+,
   Youku) variannya disamakan dengan Padlet Refkun (Private/Sharing);
   harga manual baru = harga Padlet + Rp2.000 (<= Rp10.000) / Rp5.000
   (> Rp10.000). Varian instan yang sudah ada dipertahankan.
   29 Nov 2026: 31 produk diberi "notes" (keterangan dari Padlet Refkun:
   durasi, platform, asal akun, batas device, garansi) yang tampil sebagai
   poin-poin di kotak deskripsi produk (produk.ejs). Note khusus varian
   tetap di field "note" tiap varian.
   29 Nov 2026: produk Grok AI dan Picsart DIHAPUS (ditandai KOSONG di
   Padlet) + varian ExpressVPN Private 1 Bulan dihapus (KOSONG). 46 varian
   baru dari Padlet ditambahkan ke 26 produk (durasi 3 hari, 2 minggu,
   2-3 bulan, akun seller/buyer, invite, dsb); harga varian baru = harga
   Padlet + Rp2.000/Rp5.000 lalu + Rp3.000/Rp5.000 (setara batch 16:33).
   Varian instan tidak berubah. Katalog kini 49 produk.
   29 Nov 2026 (malam): harga varian manual disesuaikan dengan pricelist
   baru Padlet yang dikirim user, dengan markup Rp2.000 (dasar <= Rp10.000) /
   Rp5.000 (Rp10.000-Rp30.000) / Rp8.000 (dasar > Rp30.000) — total 107
   varian di 48 produk. Varian instan TIDAK diubah (harga live Dongtube +
   markup, atau fixedPrice), supaya harga manual dan instan tidak tercampur.
   Harga varian manual sekarang juga bisa diubah langsung dari panel admin
   (/admin, bagian "Harga aplikasi manual") lewat tabel web_price_overrides
   di database; harga katalog di file ini tetap jadi bawaan.
   29 Nov 2026: harga CapCut disamakan ke Padlet (semua varian): Sharing
   1 Bulan Rp22.000, Private 1 Minggu (Instan) Rp17.000, Private 1 Bulan
   (Instan) Rp45.000. Varian instan CapCut memakai flag "fixedPrice":
   harga jual tetap dari katalog meski ada match live Dongtube (pencocokan
   tetap dipakai untuk stok dan pengiriman instan). Markup admin di /admin
   tidak memengaruhi harga CapCut.
   Harga jual instan live berasal dari lib/premium.js (modal Dongtube +30%,
   dibulatkan ke atas ke Rp500 terdekat) dan menjadi sumber kebenaran saat order.
   Harga/stok varian instan yang tertulis di file ini HANYA fallback saat
   Dongtube tidak terjangkau (dan harga CapCut fixedPrice): jangan jadikan
   patokan harga jual instan, karena harga/stok live berubah di Dongtube.
   29 Nov 2026: koreksi harga 7 varian manual dari daftar Padlet yang
   dikirim user (harga lama dari Padlet Juli, sudah di bawah modal
   Padlet terbaru): WeTV Private 1 Bulan Rp32.000 -> Rp40.000, HBO Max
   Sharing Rp22.000 -> Rp30.000, HBO Max Private Rp42.000 -> Rp105.000,
   Apple Music Family Rp22.000 -> Rp25.000, Claude Pro Sharing
   Rp47.000 -> Rp90.000, Studocu Rp22.000 -> Rp30.000, WPS Rp13.000 ->
   Rp17.000. Varian manual lain yang harganya sudah DI ATAS level
   (Padlet + markup) dibiarkan, tidak diturunkan.
   29 Nov 2026: varian Wink VIP 1 Bulan Rp27.000 DIHAPUS atas permintaan
   user (tidak ada di Padlet; Wink di Padlet hanya Seminggu Rp6.000).
   Ikon di public/assets/icon/, logo toko di public/img/logo.png. */
const PRODUCTS = [
  {
    "id": "netflix",
    "name": "Netflix",
    "cat": "Streaming",
    "color": "#b00610",
    "icon": "/assets/icon/netflix.svg",
    "desc": "Streaming film & serial 4K UHD. Akun berbentuk profil cocok untuk nonton di HP, tablet, laptop, dan TV.",
    "warranty": "Profil private bergaransi penuh selama masa aktif. Akun sharing bergaransi terbatas (kendala login & profil terhapus).",
    "notes": [
      "1 akun Netflix bisa 5 profil dan 4 layar bersamaan.",
      "1 Profil 1 user: 1 profil dijual ke 1 orang, jarang screen limit.",
      "1 Profil 2 user: 1 profil dijual ke 2 orang, sering screen limit.",
      "Screen limit artinya tidak bisa menonton dan harus menunggu orang lain berhenti menonton.",
      "Semua akun dari seller."
    ],
    "variants": [
      {
        "label": "Sharing 1 Profil 2 User 1 Bulan",
        "price": 22000,
        "instant": false,
        "stock": 0,
        "note": "1 profil dipakai 2 user, hemat"
      },
      {
        "label": "1 Profil 1 User 1 Bulan",
        "price": 40000,
        "instant": false,
        "stock": 0,
        "note": "Profil khusus untuk kamu sendiri"
      },
      {
        "label": "Private 1 Akun 1 Bulan",
        "price": 67000,
        "instant": false,
        "stock": 0,
        "note": "Satu akun penuh, semua profil milik kamu"
      },
      {
        "label": "Sharing 20D+ 1P2U Instan",
        "price": 35500,
        "instant": true,
        "stock": 0,
        "note": "Terkirim otomatis, durasi 20 hari+"
      },
      {
        "label": "1 Profil 1 User 2 Bulan",
        "price": 72000,
        "instant": false,
        "stock": 0,
        "note": "Profil khusus untuk kamu sendiri"
      },
      {
        "label": "1 Profil 1 User 3 Bulan",
        "price": 104000,
        "instant": false,
        "stock": 0,
        "note": "Profil khusus untuk kamu sendiri"
      },
      {
        "label": "Sharing 1 Profil 2 User 2 Bulan",
        "price": 42000,
        "instant": false,
        "stock": 0,
        "note": "1 profil dipakai 2 user, hemat"
      },
      {
        "label": "Sharing 1 Profil 2 User 3 Bulan",
        "price": 59000,
        "instant": false,
        "stock": 0,
        "note": "1 profil dipakai 2 user, hemat"
      }
    ]
  },
  {
    "id": "spotify",
    "name": "Spotify",
    "cat": "Musik",
    "color": "#1db954",
    "icon": "/assets/icon/spotify.svg",
    "desc": "Musik & podcast tanpa iklan, bisa download dan dengarkan offline. Aktivasi ke akun Spotify kamu sendiri.",
    "warranty": "Varian Bergaransi: garansi penuh 1 bulan (backfree/kick dari family plan diganti). Varian No Garansi: tidak ada klaim setelah akun terkirim.",
    "notes": [
      "Akun sendiri atau akun toko.",
      "Legal, dibayar resmi."
    ],
    "variants": [
      {
        "label": "1 Bulan No Garansi (Instan)",
        "price": 15500,
        "instant": true,
        "stock": 0,
        "note": "Terkirim otomatis, tanpa garansi"
      },
      {
        "label": "Individual 1 Bulan",
        "price": 22000,
        "instant": false,
        "stock": 0,
        "note": "Diaktifkan ke email Spotify kamu"
      },
      {
        "label": "1 Bulan Bergaransi (Instan)",
        "price": 28000,
        "instant": true,
        "stock": 3,
        "note": "Terkirim otomatis, garansi 1 bulan"
      },
      {
        "label": "Individual 3 Bulan",
        "price": 57000,
        "instant": false,
        "stock": 0,
        "note": "Lebih hemat untuk pemakaian lama"
      },
      {
        "label": "Individual 2 Bulan",
        "price": 38000,
        "instant": false,
        "stock": 0,
        "note": "Diaktifkan ke email Spotify kamu"
      }
    ]
  },
  {
    "id": "capcut",
    "name": "CapCut Pro",
    "cat": "Editing",
    "color": "#111111",
    "icon": "/assets/icon/capcut.png",
    "desc": "Editor video CapCut versi Pro: semua efek, filter, transisi, dan template premium terbuka, tanpa watermark.",
    "warranty": "Akun private bergaransi selama masa aktif. Login hanya di perangkat kamu sendiri.",
    "notes": [
      "Private dan Sharing pakai akun dari seller.",
      "Garansi backfree."
    ],
    "variants": [
      {
        "label": "Sharing 1 Bulan",
        "price": 17000,
        "instant": false,
        "stock": 0,
        "note": "1 akun untuk 3 orang, max 1 device per orang, ready selalu"
      },
      {
        "label": "Private 1 Minggu (Instan)",
        "price": 17000,
        "instant": true,
        "fixedPrice": true,
        "stock": 10,
        "note": "Terkirim otomatis, 1 akun untuk 1 orang, max 2-3 device"
      },
      {
        "label": "Private 1 Bulan (Instan)",
        "price": 45000,
        "instant": true,
        "fixedPrice": true,
        "stock": 0,
        "note": "Terkirim otomatis, 1 akun untuk 1 orang, max 2-3 device"
      }
    ]
  },
  {
    "id": "canva",
    "name": "Canva Pro",
    "cat": "Editing",
    "color": "#7d2ae8",
    "icon": "/assets/icon/canva.png",
    "desc": "Desain apa pun dengan Canva Pro: template premium, background remover, magic resize, dan jutaan elemen pro.",
    "warranty": "Invite & member: garansi selama masa aktif selama tidak keluar dari tim. Head/owner: garansi penuh 1 bulan.",
    "notes": [
      "Brandkit: bisa upload font dan merk sendiri.",
      "Lifetime: tidak perlu pindah tim tiap bulan."
    ],
    "variants": [
      {
        "label": "Pro Invite 1 Bulan (Instan)",
        "price": 1500,
        "instant": true,
        "stock": 45,
        "note": "Terkirim otomatis, di-invite ke email kamu"
      },
      {
        "label": "Member 1 Bulan",
        "price": 3000,
        "instant": false,
        "stock": 0,
        "note": "Masuk tim Canva seller, aktif 1 bulan"
      },
      {
        "label": "Head / Owner 1 Bulan (Instan)",
        "price": 3500,
        "instant": true,
        "stock": 0,
        "note": "Terkirim otomatis, kamu jadi head tim"
      },
      {
        "label": "Member Lifetime",
        "price": 15000,
        "instant": false,
        "stock": 0,
        "note": "Sekali bayar, selama tim aktif, tanpa brandkit, garansi 6 bulan"
      },
      {
        "label": "Member 1 Tahun",
        "price": 8000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan penuh"
      },
      {
        "label": "Member 3 Bulan",
        "price": 4000,
        "instant": false,
        "stock": 0,
        "note": "Masuk tim Canva seller, aktif 3 bulan"
      },
      {
        "label": "Member 6 Bulan",
        "price": 6000,
        "instant": false,
        "stock": 0,
        "note": "Masuk tim Canva seller, aktif 6 bulan"
      }
    ]
  },
  {
    "id": "youtube",
    "name": "YouTube Premium",
    "cat": "Streaming",
    "color": "#ff0000",
    "icon": "/assets/icon/youtube.svg",
    "desc": "YouTube tanpa iklan, putar di latar belakang, download video, termasuk YouTube Music Premium.",
    "warranty": "Akun seller: garansi selama masa aktif. Akun buyer (email kamu): garansi invite selama masa aktif.",
    "notes": [
      "Durasi 1 bulan.",
      "Individu max 12 bulan, Family Head max 1 bulan.",
      "Invite max 2 bulan.",
      "Wajib pakai email fresh atau baru supaya tidak ada verifikasi."
    ],
    "variants": [
      {
        "label": "Family 1 Bulan",
        "price": 13000,
        "instant": false,
        "stock": 0,
        "note": "Slot family, di-invite ke email kamu"
      },
      {
        "label": "Individu Akun Seller 1 Bulan",
        "price": 15000,
        "instant": false,
        "stock": 0,
        "note": "Login pakai akun dari seller"
      },
      {
        "label": "Individu Akun Buyer 1 Bulan",
        "price": 10000,
        "instant": false,
        "stock": 0,
        "note": "Premium aktif di email kamu sendiri"
      },
      {
        "label": "Family Head Akun Seller 1 Bulan",
        "price": 17000,
        "instant": false,
        "stock": 0,
        "note": "Family head dari seller"
      },
      {
        "label": "Family Head Akun Buyer 1 Bulan",
        "price": 11000,
        "instant": false,
        "stock": 0,
        "note": "Family head di email kamu sendiri"
      },
      {
        "label": "Invite Family Akun Seller 1 Bulan",
        "price": 9000,
        "instant": false,
        "stock": 0,
        "note": "Invite family dari seller"
      },
      {
        "label": "Invite Family Akun Buyer 1 Bulan",
        "price": 8000,
        "instant": false,
        "stock": 0,
        "note": "Invite family ke email kamu sendiri"
      }
    ]
  },
  {
    "id": "wink",
    "name": "Wink VIP",
    "cat": "Editing",
    "color": "#f0567a",
    "icon": "/assets/icon/wink.png",
    "desc": "Retouch foto & video AI: perjelas foto buram, perbaiki kualitas video, dan fitur VIP Wink lainnya.",
    "warranty": "Garansi selama masa aktif untuk kendala login. Satu akun untuk satu perangkat.",
    "notes": [
      "Bisa di Android dan iOS.",
      "Akun dari seller."
    ],
    "variants": [
      {
        "label": "VIP 3-7 Hari (Instan)",
        "price": 5500,
        "instant": true,
        "stock": 12,
        "note": "Terkirim otomatis, durasi acak 3-7 hari"
      },
      {
        "label": "VIP 1 Minggu",
        "price": 8000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 7 hari penuh"
      }
    ]
  },
  {
    "id": "meitu",
    "name": "Meitu VIP",
    "cat": "Editing",
    "color": "#ff7d9c",
    "icon": "/assets/icon/meitu.png",
    "desc": "Edit foto ala Korea: filter VIP, retouch wajah, hapus objek, dan fitur premium Meitu lainnya.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Bisa di Android dan iOS."
    ],
    "variants": [
      {
        "label": "VIP 3-7 Hari (Instan)",
        "price": 5500,
        "instant": true,
        "stock": 9,
        "note": "Terkirim otomatis, durasi acak 3-7 hari"
      },
      {
        "label": "VIP 1 Bulan",
        "price": 22000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari penuh"
      },
      {
        "label": "Private Android 1 Minggu",
        "price": 9000,
        "instant": false,
        "stock": 0,
        "note": "Akun private, khusus Android"
      },
      {
        "label": "Private iOS 1 Minggu",
        "price": 9000,
        "instant": false,
        "stock": 0,
        "note": "Akun private, khusus iOS"
      }
    ]
  },
  {
    "id": "viu",
    "name": "Viu Premium",
    "cat": "Streaming",
    "color": "#f5a800",
    "icon": "/assets/icon/viu.png",
    "desc": "Drama Korea, variety show, dan drama Asia dengan subtitle Indonesia, tanpa iklan, bisa download.",
    "warranty": "Lifetime: garansi 30 hari pertama untuk kendala login. Bulanan: garansi selama masa aktif.",
    "notes": [
      "Akun private dari seller."
    ],
    "variants": [
      {
        "label": "Premium Lifetime (Instan)",
        "price": 1000,
        "instant": true,
        "stock": 158,
        "note": "Terkirim otomatis, sekali bayar selamanya"
      },
      {
        "label": "Premium 1 Bulan",
        "price": 13000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "Premium 1 Tahun",
        "price": 15000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      },
      {
        "label": "Premium 6 Bulan",
        "price": 9000,
        "instant": false,
        "stock": 0,
        "note": "Akun private dari seller"
      }
    ]
  },
  {
    "id": "primevideo",
    "name": "Prime Video",
    "cat": "Streaming",
    "color": "#00a8e1",
    "icon": "/assets/icon/primevideo.png",
    "desc": "Film & serial Amazon Original, bisa nonton di 3 perangkat bersamaan (private).",
    "warranty": "Private bergaransi penuh selama masa aktif.",
    "variants": [
      {
        "label": "Sharing 1 Bulan",
        "price": 8000,
        "instant": false,
        "stock": 0,
        "note": "Profil sharing"
      },
      {
        "label": "Private 1 Bulan (Instan)",
        "price": 10500,
        "instant": true,
        "stock": 3,
        "note": "Terkirim otomatis, akun private"
      }
    ]
  },
  {
    "id": "alightmotion",
    "name": "Alight Motion Pro",
    "cat": "Editing",
    "color": "#00c2a8",
    "icon": "/assets/icon/alightmotion.png",
    "desc": "Editor video & motion graphic Android: semua efek premium, tanpa watermark, ekspor kualitas penuh.",
    "warranty": "Garansi selama masa aktif untuk kendala login di 1 perangkat.",
    "notes": [
      "Durasi 1 tahun, bisa di Android dan iOS."
    ],
        "variants": [
      {
        "label": "Sharing 1 Tahun",
        "price": 5000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun dari toko"
      },
      {
        "label": "Private 1 Tahun",
        "price": 9000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun kamu sendiri"
      },
      {
        "label": "Private 1 Tahun (Email Seller)",
        "price": 11000,
        "instant": false,
        "stock": 0,
        "note": "Akun dari seller"
      },
      {
        "label": "Pro 1 Tahun (Instan)",
        "price": 1000,
        "instant": true,
        "stock": 22,
        "note": "Terkirim otomatis, aktif 12 bulan"
      }
    ]
  },
  {
    "id": "vidio",
    "name": "Vidio Platinum",
    "cat": "Streaming",
    "color": "#0e4fd8",
    "icon": "/assets/icon/vidio.png",
    "desc": "Nonton bola (Liga 1, UCL via paket tertentu), Vidio Original Series, TV nasional, dan film tanpa iklan.",
    "warranty": "Garansi selama masa aktif. Paket mobile hanya untuk HP/tablet.",
    "notes": [
      "All device bisa di TV, HP, laptop, PC, dan tablet.",
      "Mobile hanya bisa di HP dan tablet.",
      "Sharing dijual ke 2 orang, Private dijual ke 1 orang.",
      "Akun dari seller.",
      "Platinum akses semua fitur kecuali EPL.",
      "Tidak termasuk langganan Express."
    ],
        "variants": [
      {
        "label": "Mobile 1 Bulan (Instan)",
        "price": 44000,
        "instant": true,
        "stock": 3,
        "note": "Terkirim otomatis, khusus HP/tablet"
      },
      {
        "label": "Mobile Sharing 1 Bulan",
        "price": 24000,
        "instant": false,
        "stock": 0,
        "note": "Khusus HP/tablet"
      },
      {
        "label": "Mobile Private 1 Bulan",
        "price": 40000,
        "instant": false,
        "stock": 0,
        "note": "Khusus HP/tablet"
      },
      {
        "label": "Semua Perangkat Sharing 1 Bulan",
        "price": 28000,
        "instant": false,
        "stock": 0,
        "note": "HP, laptop, dan TV"
      },
      {
        "label": "Semua Perangkat Private 1 Bulan",
        "price": 50000,
        "instant": false,
        "stock": 0,
        "note": "HP, laptop, dan TV"
      }
    ]
  },
  {
    "id": "wetv",
    "name": "WeTV VIP",
    "cat": "Streaming",
    "color": "#ff7a1a",
    "icon": "/assets/icon/wetv.png",
    "desc": "Drama China, Thailand, Korea, dan anime dengan subtitle Indonesia. Konten VIP terbuka semua.",
    "warranty": "Sharing bergaransi terbatas. Private bergaransi penuh selama masa aktif.",
    "variants": [
      {
        "label": "Sharing 6 User 1 Bulan (Instan)",
        "price": 7000,
        "instant": true,
        "stock": 6,
        "note": "Terkirim otomatis, 1 akun 6 user"
      },
      {
        "label": "Sharing 1 Bulan",
        "price": 10000,
        "instant": false,
        "stock": 0,
        "note": "Akun sharing reguler"
      },
      {
        "label": "Private 1 Bulan",
        "price": 35000,
        "instant": false,
        "stock": 0,
        "note": "Akun khusus untuk kamu"
      }
    ]
  },
  {
    "id": "iqiyi",
    "name": "iQIYI VIP",
    "cat": "Streaming",
    "color": "#00c853",
    "icon": "/assets/icon/iqiyi.png",
    "desc": "Drama Asia & anime VIP iQIYI: tayang lebih dulu, kualitas HD, tanpa iklan.",
    "warranty": "Sharing bergaransi terbatas. Private bergaransi penuh selama masa aktif.",
        "variants": [
      {
        "label": "Sharing 1 Bulan (Instan)",
        "price": 8000,
        "instant": true,
        "stock": 3,
        "note": "Terkirim otomatis, akun sharing"
      },
      {
        "label": "Sharing 1 Bulan Anti Limit",
        "price": 21000,
        "instant": false,
        "stock": 0,
        "note": "Anti limit, pakai akun dari toko"
      },
      {
        "label": "Sharing 1 Tahun",
        "price": 20000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun dari toko"
      },
      {
        "label": "Private 1 Bulan",
        "price": 34000,
        "instant": false,
        "stock": 0,
        "note": "Akun khusus untuk kamu"
      }
    ]
  },
  {
    "id": "hmavpn",
    "name": "HMA VPN",
    "cat": "VPN",
    "color": "#7a1fa2",
    "icon": "/assets/icon/hmavpn.svg",
    "desc": "HideMyAss VPN: server di 190+ negara, koneksi cepat, tanpa log, untuk streaming & browsing aman.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
        "variants": [
      {
        "label": "Sharing 7 Hari",
        "price": 7000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun dari toko"
      },
      {
        "label": "Private 7 Hari",
        "price": 9000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun kamu sendiri"
      },
      {
        "label": "Private 1 Bulan (Instan)",
        "price": 8500,
        "instant": true,
        "stock": 10,
        "note": "Terkirim otomatis"
      }
    ]
  },
  {
    "id": "avira",
    "name": "Avira Prime",
    "cat": "VPN",
    "color": "#e30613",
    "icon": "/assets/icon/avira.svg",
    "desc": "Avira Prime: antivirus premium + VPN unlimited + password manager dalam satu lisensi.",
    "warranty": "Garansi selama masa aktif untuk kendala aktivasi lisensi.",
    "variants": [
      {
        "label": "Prime 3 Bulan (Instan)",
        "price": 1500,
        "instant": true,
        "stock": 6,
        "note": "Terkirim otomatis, lisensi 3 bulan"
      }
    ]
  },
  {
    "id": "disney",
    "name": "Disney+ Hotstar",
    "cat": "Streaming",
    "color": "#113ccf",
    "icon": "/assets/icon/disney.png",
    "desc": "Film Disney, Pixar, Marvel, Star Wars, dan tayangan Hotstar. Nonton di HP & TV.",
    "warranty": "Sharing bergaransi terbatas. Private bergaransi penuh selama masa aktif.",
    "notes": [
      "Akun dari seller, tinggal login."
    ],
    "variants": [
      {
        "label": "Sharing 1 Bulan",
        "price": 22000,
        "instant": false,
        "stock": 0,
        "note": "Profil sharing"
      },
      {
        "label": "Private 1 Bulan",
        "price": 37000,
        "instant": false,
        "stock": 0,
        "note": "Akun khusus untuk kamu"
      },
      {
        "label": "Sharing 1 Tahun",
        "price": 47000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      },
      {
        "label": "Sharing 6 User 1 Bulan",
        "price": 35000,
        "instant": false,
        "stock": 0,
        "note": "1 akun dipakai 6 user"
      },
      {
        "label": "Sharing 3 User Unlimited 1 Bulan",
        "price": 58000,
        "instant": false,
        "stock": 0,
        "note": "3 user, tanpa batas"
      }
    ]
  },
  {
    "id": "hbomax",
    "name": "HBO Max",
    "cat": "Streaming",
    "color": "#5822b4",
    "icon": "/assets/icon/hbomax.svg",
    "desc": "Serial HBO, film Warner Bros, DC, dan Max Originals dengan subtitle Indonesia.",
    "warranty": "Sharing bergaransi terbatas. Private bergaransi penuh selama masa aktif.",
    "variants": [
      {
        "label": "Sharing 1 Bulan",
        "price": 25000,
        "instant": false,
        "stock": 0,
        "note": "Profil sharing"
      },
      {
        "label": "Private 1 Bulan",
        "price": 103000,
        "instant": false,
        "stock": 0,
        "note": "Akun khusus untuk kamu"
      }
    ]
  },
  {
    "id": "applemusic",
    "name": "Apple Music",
    "cat": "Musik",
    "color": "#fa243c",
    "icon": "/assets/icon/applemusic.svg",
    "desc": "100 juta lagu lossless & spatial audio, tanpa iklan. Bisa di Android maupun iPhone.",
    "warranty": "Garansi selama masa aktif untuk kendala invite/aktivasi.",
    "notes": [
      "Durasi 1 bulan.",
      "Individual dan Family Head dari seller, hanya bisa di Android.",
      "Invite bisa pakai akun kamu sendiri, bisa di Android."
    ],
    "variants": [
      {
        "label": "Family 1 Bulan",
        "price": 20000,
        "instant": false,
        "stock": 0,
        "note": "Slot family, invite ke Apple ID kamu"
      },
      {
        "label": "Individual 1 Bulan",
        "price": 17000,
        "instant": false,
        "stock": 0,
        "note": "Aktif di Apple ID kamu sendiri"
      },
      {
        "label": "Individual 3 Bulan",
        "price": 47000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 3 bulan penuh"
      },
      {
        "label": "Invite 1 Bulan",
        "price": 8000,
        "instant": false,
        "stock": 0,
        "note": "Invite ke Apple ID kamu"
      }
    ]
  },
  {
    "id": "chatgpt",
    "name": "ChatGPT Plus",
    "cat": "AI",
    "color": "#10a37f",
    "icon": "/assets/icon/chatgpt.png",
    "desc": "Akses GPT model terbaru, respons lebih cepat, upload file, analisis data, dan pembuatan gambar.",
    "warranty": "Sharing bergaransi terbatas (riwayat chat tidak privat). Private bergaransi penuh selama masa aktif.",
    "notes": [
      "Pakai akun dari penjual."
    ],
    "variants": [
      {
        "label": "Plus Sharing 1 Bulan",
        "price": 35000,
        "instant": false,
        "stock": 0,
        "note": "Akun dipakai bersama, hemat"
      },
      {
        "label": "Plus Private 1 Bulan",
        "price": 87000,
        "instant": false,
        "stock": 0,
        "note": "Akun khusus untuk kamu sendiri"
      },
      {
        "label": "Go Sharing 1 Bulan",
        "price": 17000,
        "instant": false,
        "stock": 0,
        "note": "Langganan Go, akun dipakai bersama"
      }
    ]
  },
  {
    "id": "claude",
    "name": "Claude Pro",
    "cat": "AI",
    "color": "#d97757",
    "icon": "/assets/icon/claude.svg",
    "desc": "Claude Pro: batas pemakaian lebih besar, akses model Claude terbaru untuk menulis, coding, dan analisis dokumen panjang.",
    "warranty": "Sharing bergaransi terbatas. Private bergaransi penuh selama masa aktif.",
    "notes": [
      "Akun dari seller.",
      "Durasi 20-25 hari, terhitung 1 bulan."
    ],
    "variants": [
      {
        "label": "Pro Sharing 1 Bulan",
        "price": 88000,
        "instant": false,
        "stock": 0,
        "note": "Akun dipakai bersama"
      },
      {
        "label": "Pro Private 1 Bulan",
        "price": 87000,
        "instant": false,
        "stock": 0,
        "note": "Akun khusus untuk kamu sendiri"
      }
    ]
  },
  {
    "id": "gemini",
    "name": "Gemini Advanced",
    "cat": "AI",
    "color": "#1c7dff",
    "icon": "/assets/icon/gemini.svg",
    "desc": "Gemini Advanced (Google AI Pro): model Gemini paling canggih, terintegrasi Gmail & Docs, termasuk storage Google One sesuai paket.",
    "warranty": "Sharing bergaransi terbatas. Private bergaransi penuh selama masa aktif.",
    "notes": [
      "Full akses 1 bulan, akun private.",
      "Wajib pakai email baru atau fresh."
    ],
    "variants": [
      {
        "label": "Advanced Sharing 1 Bulan",
        "price": 37000,
        "instant": false,
        "stock": 0,
        "note": "Akun dipakai bersama"
      },
      {
        "label": "Advanced Private 1 Bulan",
        "price": 67000,
        "instant": false,
        "stock": 0,
        "note": "Akun khusus untuk kamu sendiri"
      },
      {
        "label": "Seller 1 Bulan",
        "price": 20000,
        "instant": false,
        "stock": 0,
        "note": "Akun dari seller"
      },
      {
        "label": "Buyer 1 Bulan (Invite)",
        "price": 17000,
        "instant": false,
        "stock": 0,
        "note": "Via invite ke email kamu"
      }
    ]
  },
  {
    "id": "grammarly",
    "name": "Grammarly Premium",
    "cat": "AI",
    "color": "#15c39a",
    "icon": "/assets/icon/grammarly.svg",
    "desc": "Cek grammar, ejaan, dan gaya bahasa Inggris + saran penulisan AI di semua aplikasi & browser.",
    "warranty": "Garansi selama masa aktif untuk kendala login/invite.",
        "variants": [
      {
        "label": "Sharing 1 Bulan",
        "price": 10000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun dari toko"
      },
      {
        "label": "Private 1 Bulan",
        "price": 35000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun kamu sendiri"
      }
    ]
  },
  {
    "id": "quillbot",
    "name": "QuillBot Premium",
    "cat": "AI",
    "color": "#499e29",
    "icon": "/assets/icon/quillbot.png",
    "desc": "Parafrase tanpa batas, cek grammar, plagiarism checker, dan AI writer untuk tugas & skripsi.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
        "variants": [
      {
        "label": "Sharing 1 Bulan",
        "price": 15000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun dari toko"
      },
      {
        "label": "Private 1 Bulan",
        "price": 35000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun kamu sendiri"
      }
    ]
  },
  {
    "id": "expressvpn",
    "name": "ExpressVPN",
    "cat": "VPN",
    "color": "#da3940",
    "icon": "/assets/icon/expressvpn.svg",
    "desc": "VPN premium super cepat: server 105 negara, enkripsi kelas atas, cocok untuk streaming lintas region.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "variants": [
      {
        "label": "Sharing 1 Bulan",
        "price": 22000,
        "instant": false,
        "stock": 0,
        "note": "Slot sharing, 1 perangkat"
      },
      {
        "label": "Private 1 Tahun",
        "price": 77000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      },
      {
        "label": "Private 1 Minggu",
        "price": 8000,
        "instant": false,
        "stock": 0,
        "note": "Akun khusus untuk kamu"
      }
    ]
  },
  {
    "id": "surfshark",
    "name": "Surfshark VPN",
    "cat": "VPN",
    "color": "#1eb8a6",
    "icon": "/assets/icon/surfshark.svg",
    "desc": "VPN unlimited device: satu akun untuk semua perangkat, server 100 negara, ada ad-blocker bawaan.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
        "variants": [
      {
        "label": "Private 1 Minggu",
        "price": 10000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun kamu sendiri"
      },
      {
        "label": "Sharing 1 Tahun",
        "price": 30000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun dari toko"
      }
    ]
  },
  {
    "id": "lightroom",
    "name": "Lightroom Premium",
    "cat": "Editing",
    "color": "#31a8ff",
    "icon": "/assets/icon/lightroom.png",
    "desc": "Adobe Lightroom Premium: semua preset premium, healing brush, edit RAW, dan cloud sesuai paket.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Sharing pakai akun dari penjual.",
      "Garansi 6 bulan."
    ],
    "variants": [
      {
        "label": "Premium 1 Bulan",
        "price": 22000,
        "instant": false,
        "stock": 0,
        "note": "Login akun dari seller"
      },
      {
        "label": "Premium 1 Tahun",
        "price": 47000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      },
      {
        "label": "Sharing 1 Tahun",
        "price": 15000,
        "instant": false,
        "stock": 0,
        "note": "Akun dari penjual"
      }
    ]
  },
  {
    "id": "photoroom",
    "name": "Photoroom Pro",
    "cat": "Editing",
    "color": "#5b4bd4",
    "icon": "/assets/icon/photoroom.png",
    "desc": "Hapus background otomatis, foto produk profesional, dan semua template Pro untuk jualan online.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Pakai email pembeli."
    ],
    "variants": [
      {
        "label": "Pro 1 Bulan",
        "price": 13000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "Pro 1 Tahun",
        "price": 37000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      },
      {
        "label": "Private Android/iOS 1 Tahun",
        "price": 15000,
        "instant": false,
        "stock": 0,
        "note": "Akun private, Android dan iOS"
      },
      {
        "label": "Private Windows 1 Tahun",
        "price": 25000,
        "instant": false,
        "stock": 0,
        "note": "Akun private, khusus Windows"
      }
    ]
  },
  {
    "id": "remini",
    "name": "Remini Pro",
    "cat": "Editing",
    "color": "#e8452c",
    "icon": "/assets/icon/remini.png",
    "desc": "Perjelas foto buram jadi HD dengan AI Remini Pro, termasuk AI Photos sesuai kuota paket.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Login di web, akun seller login Google."
    ],
    "variants": [
      {
        "label": "Pro 1 Minggu",
        "price": 10000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 7 hari"
      },
      {
        "label": "Pro 1 Bulan",
        "price": 22000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "Sharing 1 Bulan",
        "price": 15000,
        "instant": false,
        "stock": 0,
        "note": "Akun sharing"
      }
    ]
  },
  {
    "id": "vsco",
    "name": "VSCO Plus",
    "cat": "Editing",
    "color": "#222222",
    "icon": "/assets/icon/vsco.svg",
    "desc": "VSCO Plus: 200+ preset film, editor video, dan tools retouch premium untuk feed estetik.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Akun dari seller."
    ],
    "variants": [
      {
        "label": "Plus 1 Bulan",
        "price": 13000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "Plus 1 Tahun",
        "price": 37000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      },
      {
        "label": "Sharing 1 Tahun",
        "price": 15000,
        "instant": false,
        "stock": 0,
        "note": "Akun dari seller"
      }
    ]
  },
  {
    "id": "camscanner",
    "name": "CamScanner Premium",
    "cat": "Produktivitas",
    "color": "#0f9d58",
    "icon": "/assets/icon/camscanner.png",
    "desc": "Scan dokumen jadi PDF jernih: OCR premium, tanpa watermark, tanda tangan digital, dan cloud.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Camscanner Pro durasi 1 bulan."
    ],
        "variants": [
      {
        "label": "Sharing 1 Bulan",
        "price": 7000,
        "instant": false,
        "stock": 0,
        "note": "Akun dari seller"
      },
      {
        "label": "Private 1 Bulan",
        "price": 15000,
        "instant": false,
        "stock": 0,
        "note": "Akun dari seller"
      },
      {
        "label": "Plus Lifetime (iOS)",
        "price": 15000,
        "instant": false,
        "stock": 0,
        "note": "Lifetime, khusus iOS, login akun sendiri, hanya hapus watermark"
      }
    ]
  },
  {
    "id": "duolingo",
    "name": "Duolingo Super",
    "cat": "Produktivitas",
    "color": "#58cc02",
    "icon": "/assets/icon/duolingo.svg",
    "desc": "Belajar bahasa tanpa iklan, hati unlimited, dan latihan personal tanpa batas.",
    "warranty": "Garansi selama masa aktif untuk kendala invite family plan.",
    "notes": [
      "Family plan via invite, bisa perpanjangan dan aktivasi.",
      "Family head bisa invite 5 orang.",
      "Individual plan via login, bisa perpanjangan dan aktivasi.",
      "Proses lambat, tidak bisa buru-buru."
    ],
    "variants": [
      {
        "label": "Super 1 Bulan",
        "price": 27000,
        "instant": false,
        "stock": 0,
        "note": "Invite family plan ke akun kamu"
      },
      {
        "label": "Super 1 Tahun",
        "price": 57000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      },
      {
        "label": "Family Invite 2 Minggu",
        "price": 8000,
        "instant": false,
        "stock": 0,
        "note": "Via invite, bisa perpanjangan dan aktivasi"
      },
      {
        "label": "Family Invite 1 Bulan",
        "price": 17000,
        "instant": false,
        "stock": 0,
        "note": "Via invite, bisa perpanjangan dan aktivasi"
      },
      {
        "label": "Family Head 2 Minggu",
        "price": 20000,
        "instant": false,
        "stock": 0,
        "note": "Bisa invite 5 orang"
      },
      {
        "label": "Family Head 1 Bulan",
        "price": 35000,
        "instant": false,
        "stock": 0,
        "note": "Bisa invite 5 orang"
      },
      {
        "label": "Individual 2 Minggu",
        "price": 17000,
        "instant": false,
        "stock": 0,
        "note": "Via login, bisa perpanjangan dan aktivasi"
      },
      {
        "label": "Individual 1 Bulan",
        "price": 27000,
        "instant": false,
        "stock": 0,
        "note": "Via login, bisa perpanjangan dan aktivasi"
      }
    ]
  },
  {
    "id": "goodnotes",
    "name": "Goodnotes 6",
    "cat": "Produktivitas",
    "color": "#f2b705",
    "icon": "/assets/icon/goodnotes.png",
    "desc": "Catatan tulisan tangan iPad: semua fitur Goodnotes 6 terbuka, termasuk AI handwriting & template premium.",
    "warranty": "Garansi aktivasi. Lisensi terikat Apple ID kamu.",
    "notes": [
      "Khusus iOS.",
      "Akun dari seller, durasi 1 tahun.",
      "Garansi backfree dan update aplikasi."
    ],
    "variants": [
      {
        "label": "Premium 1 Tahun",
        "price": 12000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan di Apple ID kamu"
      },
      {
        "label": "Premium Lifetime",
        "price": 57000,
        "instant": false,
        "stock": 0,
        "note": "Sekali bayar, sesuai ketentuan Goodnotes"
      }
    ]
  },
  {
    "id": "ilovepdf",
    "name": "I Love PDF Premium",
    "cat": "Produktivitas",
    "color": "#e5322d",
    "icon": "/assets/icon/ilovepdf.svg",
    "desc": "Semua tools PDF premium tanpa batas: gabung, kompres, convert, OCR, dan tanda tangan PDF.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Akun dari seller."
    ],
    "variants": [
      {
        "label": "Premium 1 Bulan",
        "price": 13000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "Premium 1 Tahun",
        "price": 37000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      },
      {
        "label": "Premium 1 Minggu",
        "price": 7000,
        "instant": false,
        "stock": 0,
        "note": "Akun private"
      }
    ]
  },
  {
    "id": "microsoft365",
    "name": "Microsoft 365",
    "cat": "Produktivitas",
    "color": "#d83b01",
    "icon": "/assets/icon/microsoft365.png",
    "desc": "Word, Excel, PowerPoint premium + OneDrive 1 TB (sesuai paket). Untuk HP, laptop, dan tablet.",
    "warranty": "Garansi selama masa aktif untuk kendala login & aktivasi.",
    "variants": [
      {
        "label": "Personal 1 Bulan",
        "price": 27000,
        "instant": false,
        "stock": 0,
        "note": "1 pengguna, semua perangkat"
      },
      {
        "label": "Personal 1 Tahun",
        "price": 67000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      },
      {
        "label": "Invite 1 Bulan",
        "price": 7000,
        "instant": false,
        "stock": 0,
        "note": "Invite ke email kamu"
      },
      {
        "label": "Head 1 Bulan",
        "price": 15000,
        "instant": false,
        "stock": 0,
        "note": "Akun head, 1 pengguna"
      }
    ]
  },
  {
    "id": "scribd",
    "name": "Scribd Premium",
    "cat": "Produktivitas",
    "color": "#1e7b85",
    "icon": "/assets/icon/scribd.png",
    "desc": "Baca jutaan e-book, audiobook, dokumen, dan majalah tanpa batas di Scribd.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
        "variants": [
      {
        "label": "Sharing 1 Bulan",
        "price": 9000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun dari toko"
      },
      {
        "label": "Private 1 Bulan",
        "price": 17000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun kamu sendiri"
      }
    ]
  },
  {
    "id": "smallpdf",
    "name": "Smallpdf Pro",
    "cat": "Produktivitas",
    "color": "#ff5c5c",
    "icon": "/assets/icon/smallpdf.png",
    "desc": "Edit, convert, kompres, dan e-sign PDF tanpa batas dengan Smallpdf Pro.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "variants": [
      {
        "label": "Pro 1 Bulan",
        "price": 13000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "Pro 1 Tahun",
        "price": 37000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      },
      {
        "label": "Private 1 Minggu",
        "price": 7000,
        "instant": false,
        "stock": 0,
        "note": "Akun private"
      }
    ]
  },
  {
    "id": "studocu",
    "name": "Studocu Premium",
    "cat": "Produktivitas",
    "color": "#1a56db",
    "icon": "/assets/icon/studocu.png",
    "desc": "Download dokumen & rangkuman kuliah tanpa batas, tanpa blur, di Studocu Premium.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "variants": [
      {
        "label": "Premium 1 Bulan",
        "price": 25000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "Premium 3 Bulan",
        "price": 37000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 3 bulan"
      }
    ]
  },
  {
    "id": "wattpad",
    "name": "Wattpad Premium",
    "cat": "Produktivitas",
    "color": "#ff6122",
    "icon": "/assets/icon/wattpad.svg",
    "desc": "Baca cerita Wattpad tanpa iklan + akses Premium Picks dan cerita berbayar sesuai ketentuan Wattpad.",
    "warranty": "Garansi selama masa aktif untuk kendala aktivasi.",
    "variants": [
      {
        "label": "Premium 1 Bulan",
        "price": 13000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "Premium 1 Tahun",
        "price": 37000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      },
      {
        "label": "Sharing 1 Bulan",
        "price": 10000,
        "instant": false,
        "stock": 0,
        "note": "Akun sharing"
      }
    ]
  },
  {
    "id": "wps",
    "name": "WPS Premium",
    "cat": "Produktivitas",
    "color": "#e60012",
    "icon": "/assets/icon/wps.png",
    "desc": "WPS Office Premium: edit PDF penuh, semua template premium, tanpa iklan, di HP & laptop.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Akun dari seller."
    ],
    "variants": [
      {
        "label": "Premium 1 Bulan",
        "price": 15000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "Premium 1 Tahun",
        "price": 37000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      }
    ]
  },
  {
    "id": "zoom",
    "name": "Zoom Pro",
    "cat": "Produktivitas",
    "color": "#2d8cff",
    "icon": "/assets/icon/zoom.svg",
    "desc": "Zoom Workplace Pro: meeting tanpa batas 40 menit, host sampai 100 peserta, cloud recording sesuai paket.",
    "warranty": "Garansi selama masa aktif untuk kendala aktivasi lisensi.",
    "variants": [
      {
        "label": "Pro 1 Bulan",
        "price": 25000,
        "instant": false,
        "stock": 0,
        "note": "100 peserta, lisensi di email kamu"
      },
      {
        "label": "Pro 1 Tahun",
        "price": 177000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan, paling hemat"
      },
      {
        "label": "Pro 2 Minggu",
        "price": 12000,
        "instant": false,
        "stock": 0,
        "note": "100 peserta, lisensi di email kamu"
      }
    ]
  },
  {
    "id": "bstation",
    "name": "Bstation Premium",
    "cat": "Streaming",
    "color": "#fb7299",
    "icon": "/assets/icon/bstation.svg",
    "desc": "Anime & konten Bstation Premium tanpa iklan, kualitas tertinggi, tayang lebih dulu.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
        "variants": [
      {
        "label": "Sharing 1 Bulan",
        "price": 7000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun dari toko"
      },
      {
        "label": "Sharing 3 Bulan",
        "price": 10000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun dari toko"
      },
      {
        "label": "Sharing 1 Tahun",
        "price": 20000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun dari toko"
      },
      {
        "label": "Private 1 Bulan",
        "price": 30000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun kamu sendiri"
      },
      {
        "label": "Private 1 Tahun",
        "price": 158000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun kamu sendiri"
      }
    ]
  },
  {
    "id": "drakorid",
    "name": "Drakor ID Premium",
    "cat": "Streaming",
    "color": "#8e44ad",
    "icon": "/assets/icon/drakorid.svg",
    "desc": "Drama Korea subtitle Indonesia lengkap & update cepat, tanpa iklan mengganggu.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "variants": [
      {
        "label": "Premium 1 Bulan",
        "price": 10000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "Premium 1 Tahun",
        "price": 27000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      },
      {
        "label": "Sharing 1 Tahun",
        "price": 17000,
        "instant": false,
        "stock": 0,
        "note": "Akun sharing"
      }
    ]
  },
  {
    "id": "dramabox",
    "name": "DramaBox Premium",
    "cat": "Streaming",
    "color": "#e84393",
    "icon": "/assets/icon/dramabox.png",
    "desc": "Drama pendek viral DramaBox: semua episode terbuka, tanpa nunggu koin, tanpa iklan.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Akun dari seller."
    ],
    "variants": [
      {
        "label": "Premium 1 Minggu",
        "price": 10000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 7 hari"
      },
      {
        "label": "Premium 1 Bulan",
        "price": 22000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "Sharing 1 Bulan",
        "price": 15000,
        "instant": false,
        "stock": 0,
        "note": "Akun sharing"
      }
    ]
  },
  {
    "id": "loklok",
    "name": "Loklok VIP",
    "cat": "Streaming",
    "color": "#00b8a9",
    "icon": "/assets/icon/loklok.png",
    "desc": "Film & drama Asia Loklok VIP: tanpa iklan, kualitas HD, download untuk offline.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Akun sharing, durasi 1 bulan.",
      "Basic tidak bisa login TV, Standar bisa login TV."
    ],
    "variants": [
      {
        "label": "VIP 1 Bulan",
        "price": 13000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "VIP 1 Tahun",
        "price": 37000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 12 bulan"
      },
      {
        "label": "Basic 3 User 1 Bulan",
        "price": 22000,
        "instant": false,
        "stock": 0,
        "note": "3 user, tidak bisa login TV"
      },
      {
        "label": "Standar 4 User 1 Bulan",
        "price": 28000,
        "instant": false,
        "stock": 0,
        "note": "4 user, bisa login TV"
      }
    ]
  },
  {
    "id": "allinone",
    "name": "All In One Drama",
    "cat": "Streaming",
    "color": "#6c5ce7",
    "icon": "/assets/icon/allinone.svg",
    "desc": "Paket gabungan drama (Drakor, C-drama, dan lainnya) dalam satu akun praktis.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Bisa login 2 device.",
      "Satu akun untuk nonton drama sepuasnya di ChillShort, CubeTV, Dramabox, Dramadash, Dramamax, Dramanova, Dramarush, Dramawave, Flickreels, Flickshort, Freereels, Fun Drama, Hishort, Litetv, Meloshort, Micro Drama, Minutedrama, Netshort, PineDrama, RapidTV, Reelshort, Shorten, Shortmax, Sodareels, Soonshot, dan Vigloo.",
      "Akun private dari seller.",
      "Aplikasi hanya untuk Android, iOS bisa nonton lewat web Google Chrome.",
      "Garansi penuh sesuai durasi."
    ],
    "variants": [
      {
        "label": "Premium 1 Bulan",
        "price": 13000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "Premium Lifetime",
        "price": 37000,
        "instant": false,
        "stock": 0,
        "note": "Sekali bayar selama layanan aktif"
      },
      {
        "label": "Private 3 Hari",
        "price": 9000,
        "instant": false,
        "stock": 0,
        "note": "Akun private dari seller"
      },
      {
        "label": "Private 7 Hari",
        "price": 19000,
        "instant": false,
        "stock": 0,
        "note": "Akun private dari seller"
      },
      {
        "label": "Private 30 Hari",
        "price": 43000,
        "instant": false,
        "stock": 0,
        "note": "Akun private dari seller"
      }
    ]
  },
  {
    "id": "gagaoolala",
    "name": "GagaOOLala VIP",
    "cat": "Streaming",
    "color": "#fd79a8",
    "icon": "/assets/icon/gagaoolala.png",
    "desc": "Streaming khusus konten LGBTQ+ Asia & internasional, semua judul VIP terbuka.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Akun dari seller."
    ],
    "variants": [
      {
        "label": "VIP 1 Bulan",
        "price": 22000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 30 hari"
      },
      {
        "label": "VIP 3 Bulan",
        "price": 37000,
        "instant": false,
        "stock": 0,
        "note": "Aktif 3 bulan"
      },
      {
        "label": "Sharing 1 Bulan",
        "price": 10000,
        "instant": false,
        "stock": 0,
        "note": "Akun dari seller"
      }
    ]
  },
  {
    "id": "youku",
    "name": "Youku VIP",
    "cat": "Streaming",
    "color": "#1e88e5",
    "icon": "/assets/icon/youku.png",
    "desc": "Drama & variety China Youku VIP dengan subtitle, tayang bersamaan dengan China.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
        "variants": [
      {
        "label": "Sharing 1 Bulan",
        "price": 7000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun dari toko"
      },
      {
        "label": "Sharing 3 Bulan",
        "price": 17000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun dari toko"
      },
      {
        "label": "Sharing 1 Tahun",
        "price": 25000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun dari toko"
      },
      {
        "label": "Private 1 Bulan",
        "price": 32000,
        "instant": false,
        "stock": 0,
        "note": "Pakai akun kamu sendiri"
      }
    ]
  },
  {
    "id": "rctiplus",
    "name": "RCTI+ Premium",
    "cat": "Streaming",
    "color": "#c62828",
    "icon": "/assets/icon/rctiplus.png",
    "desc": "Sinetron, bola, dan tayangan MNC Group premium di RCTI+ tanpa iklan.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Durasi 1 bulan."
    ],
        "variants": [
      {
        "label": "Private Sport 1 Bulan",
        "price": 27000,
        "instant": false,
        "stock": 0,
        "note": "Akun dari seller"
      }
    ]
  },
  {
    "id": "visionplus",
    "name": "Vision+ Premium",
    "cat": "Streaming",
    "color": "#00838f",
    "icon": "/assets/icon/visionplus.png",
    "desc": "Vision+ Premium: channel TV, sport, dan original series tanpa iklan.",
    "warranty": "Garansi selama masa aktif untuk kendala login.",
    "notes": [
      "Durasi 1 bulan, akun dari seller."
    ],
        "variants": [
      {
        "label": "Private PayTV 1 Bulan",
        "price": 20000,
        "instant": false,
        "stock": 0,
        "note": "Akun dari seller, bisa timnas"
      },
      {
        "label": "Private Sport 1 Bulan",
        "price": 27000,
        "instant": false,
        "stock": 0,
        "note": "Akun dari seller, bisa timnas"
      },
      {
        "label": "Private Premium 1 Bulan",
        "price": 29000,
        "instant": false,
        "stock": 0,
        "note": "Akun dari seller"
      }
    ]
  }
];

function minPrice(p) {
  if (!p || !Array.isArray(p.variants) || !p.variants.length) return 0;
  /* Harga "Mulai dari" di landing: varian instan yang cocok memakai harga
     live (match.livePrice), bukan harga statis di file ini. Bila belum ada
     match (Dongtube tidak terjangkau), pakai harga statis sebagai fallback. */
  return Math.min(...p.variants.map((v) => Number(v.match ? v.match.livePrice : v.price) || 0));
}
function hasInstant(p) {
  return Array.isArray(p.variants) && p.variants.some((v) => v.instant);
}
/* Total stok varian instan: stok live (match.liveStock) bila ada,
   kalau tidak nilai statis dari katalog ini (fallback saja, bukan sumber
   kebenaran — stok segar diambil dari GET /api/prem/stock/{id}).
   Dua varian yang cocok ke SATU produk Dongtube yang sama (satu pool
   stok, mis. Invite dan Head/Owner Canva) dihitung SEKALI, bukan
   dijumlah dua kali — kalau tidak, kartu toko menampilkan stok ganda
   dari jumlah sebenarnya. */
function instantStock(p) {
  if (!Array.isArray(p.variants)) return 0;
  const seen = new Set();
  let total = 0;
  for (const v of p.variants) {
    if (!v.instant) continue;
    const id = v.match && v.match.dongtubeId ? String(v.match.dongtubeId) : null;
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    total += Number(v.match ? v.match.liveStock : v.stock) || 0;
  }
  return total;
}
function byId(id) { return PRODUCTS.find((p) => p.id === String(id)) || null; }
const CATEGORIES = [...new Set(PRODUCTS.map((p) => p.cat))];

module.exports = { PRODUCTS, CATEGORIES, minPrice, hasInstant, instantStock, byId };
