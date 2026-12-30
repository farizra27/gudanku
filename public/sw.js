// GudanKu PWA Service Worker (v4)
// - File build Next.js (/_next/...) TIDAK pernah di-cache oleh SW: nama file berubah setiap build,
//   sehingga cache lama bisa menyebabkan ChunkLoadError setelah build ulang.
// - Halaman (navigasi) memakai network-first; cache hanya dipakai saat benar-benar offline.
const CACHE_NAME = 'gudanku-next-pwa-v50';

const CORE_ROUTES = [
  '/',
  '/riwayat-harga',
  '/riwayat-opname',
  '/aset/riwayat-mutasi',
  '/mutasi-barang',
  '/proyek',
  '/proyek/tasks',
  '/barang-di-proyek',
  '/barang-di-gudang',
  '/gudang',
  '/pembelian',
  '/aset',
  '/material',
  '/progres-kerja',
  '/settings',
  '/rab',
  '/rab/dwg',
  '/upahku',
  '/upahku/absen',
  '/upahku/absen/rekap',
  '/upahku/borongan',
  '/upahku/bayar',
  '/upahku/biaya',
  '/upahku/kasbon',
  '/upahku/tukang',
  '/upahku/import',
  '/manifest.json',
  '/icons/icon-192.svg',
  '/icons/icon-512.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ROUTES).catch(() => undefined))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME && !k.startsWith('kasku-')).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/** Sinyal lemah: satu permintaan halaman yang gagal dicoba sekali lagi sebelum memakai simpanan. */
const fetchPage = (request) =>
  fetch(request).catch((err) => {
    if (self.navigator && self.navigator.onLine === false) throw err;
    return new Promise((r) => setTimeout(r, 700)).then(() => fetch(request));
  });

/**
 * Halaman yang tidak punya simpanan diganti beranda aplikasinya sendiri (Settings tetap Settings, RaB.Ku tetap RaB.Ku),
 * bukan Dashboard GudanKu. Dialihkan, bukan diisi langsung, supaya alamat dan isi halamannya sama.
 */
const sectionFallback = async (url) => {
  const home = ['/settings', '/rab', '/upahku'].find((h) => url.pathname === h || url.pathname.startsWith(h + '/'));
  if (home && url.pathname !== home && (await caches.match(home))) return Response.redirect(home, 302);
  return caches.match('/');
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Biarkan browser mengambil aset build langsung dari server (tanpa SW).
  if (url.pathname.startsWith('/_next/')) return;
  // KasKu punya service worker sendiri (/kasku-sw.js).
  if (url.pathname === '/kasku' || url.pathname.startsWith('/kasku/')) return;
  // API route (impor harga Google Sheet / URL / pencarian) selalu langsung ke server.
  if (url.pathname.startsWith('/api/')) return;

  const isNavigation = request.mode === 'navigate';

  event.respondWith(
    (isNavigation ? fetchPage(request) : fetch(request))
      .then((res) => {
        if (res && res.status === 200 && (isNavigation || CORE_ROUTES.includes(url.pathname))) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return res;
      })
      .catch(() =>
        caches
          .match(request, isNavigation ? { ignoreSearch: true } : undefined)
          .then((cached) => cached || (isNavigation ? sectionFallback(url) : undefined))
          .then((res) => res || Response.error())
      )
  );
});
