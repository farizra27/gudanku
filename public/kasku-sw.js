// KasKu — service worker sendiri (scope /kasku), terpisah dari /sw.js milik GudanKu.
// Berbeda dengan GudanKu, file build IKUT disimpan supaya aplikasi terbuka penuh tanpa internet.
// Halaman baru disimpan hanya setelah semua file build-nya tersimpan, jadi pasangannya selalu cocok.
const CACHE = 'kasku-v2';
const HALAMAN = ['/kasku', '/kasku/pendamping'];
// Hanya OWNER & ADMIN: disimpan saat pertama dibuka, supaya HP Staff KasKu tidak ikut mengunduhnya.
const SAAT_DIBUKA = ['/kasku/settings', '/kasku/ringkasan', '/kasku/catatan', '/kasku/proyek', '/kasku/laporan', '/kasku/periksa'];
const LAIN = ['/kasku/manifest.json', '/kasku/icon-192.png', '/kasku/icon-512.png'];
const BATAS_TUNGGU = 4000;

const daftarFile = (teks) =>
  [...teks.matchAll(/static\/(?:chunks|css|media)\/[^"'\\)\s?<>]+\.(?:js|css|woff2?)/g)].map((m) => '/_next/' + m[0]);

async function simpanFile(cache, url, sudah) {
  if (sudah.has(url)) return;
  sudah.add(url);
  let res = await cache.match(url);
  if (!res) {
    res = await fetch(url);
    if (!res.ok) throw new Error(url + ' ' + res.status);
    await cache.put(url, res.clone());
  }
  if (url.endsWith('.css')) {
    for (const f of daftarFile((await res.text()).replace(/url\((["']?)(?:\.\.\/|\/_next\/static\/)media\//g, 'url($1static/media/'))) {
      await simpanFile(cache, f, sudah);
    }
  }
}

async function simpanHalaman(path, res) {
  const cache = await caches.open(CACHE);
  const sudah = new Set();
  await Promise.all([...new Set(daftarFile(await res.clone().text()))].map((u) => simpanFile(cache, u, sudah)));
  await cache.put(path, res);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(LAIN);
      for (const p of HALAMAN) {
        const res = await fetch(p, { cache: 'no-store' });
        if (!res.ok || res.redirected) throw new Error(p + ' ' + res.status);
        await simpanHalaman(p, res);
      }
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('kasku-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function bukaHalaman(event, path) {
  const jaringan = fetch(event.request).then((res) => {
    if (res.ok && !res.redirected) event.waitUntil(simpanHalaman(path, res.clone()).catch(() => undefined));
    return res;
  });
  jaringan.catch(() => undefined);
  const simpanan = await caches.match(path, { cacheName: CACHE });
  if (!simpanan) return jaringan;
  // Sinyal lemah: jangan biarkan layar kosong, pakai simpanan setelah 4 detik.
  const tunggu = new Promise((r) => setTimeout(() => r(simpanan), BATAS_TUNGGU));
  const res = await Promise.race([jaringan.catch(() => simpanan), tunggu]);
  return res.ok ? res : simpanan;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname.replace(/(.)\/$/, '$1');
  if (request.mode === 'navigate') {
    if (HALAMAN.includes(path) || SAAT_DIBUKA.includes(path)) {
      const kerja = bukaHalaman(event, path);
      event.waitUntil(kerja.then(() => undefined, () => undefined));
      event.respondWith(kerja);
    }
    return;
  }
  if (url.pathname.startsWith('/_next/static/') || LAIN.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname, { cacheName: CACHE }).then((r) => r || fetch(request)));
  }
});
