const CACHE_NAME = 'persuratan-subdit5-v35';
const STATIC_ASSETS = [
  './index.html',
  './manifest.json',
  './assets/icon-192.jpg',
  './assets/kop-surat.jpeg',
  './assets/js/airport-map-logic.js',
  './assets/js/airport-map.js',
  './assets/js/portal-logic.js',
  './assets/js/swr-cache.js',
  './assets/js/tarif-module.js',
  'https://cdn.tailwindcss.com',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap'
];

/* Install: Precache aset statis dan langsung skip waiting */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const results = await Promise.allSettled(
        STATIC_ASSETS.map((asset) => cache.add(asset).catch((err) => console.warn(`Gagal mem-precache aset ${asset}:`, err)))
      );
      return results;
    })
  );
  self.skipWaiting();
});

/* Activate: Bersihkan seluruh cache versi lama dan klaim kontrol klien */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) return caches.delete(key);
        })
      );
    })
  );
  self.clients.claim();
});

/* Fetch Routing */
self.addEventListener('fetch', (event) => {
  // Jangan pernah mengintersepsi permintaan non-GET (POST unggah berkas, dsb.)
  if (event.request.method !== 'GET') {
    return;
  }

  const reqUrl = event.request.url;

  // 1. Lewatkan panggilan API Google Apps Script langsung ke jaringan native browser
  if (
    reqUrl.includes('script.google.com') ||
    reqUrl.includes('script.googleusercontent.com') ||
    reqUrl.includes('google.com/macros')
  ) {
    return;
  }

  // 1b. Lewatkan tile peta langsung ke jaringan
  if (
    reqUrl.includes('tile.openstreetmap.org') ||
    reqUrl.includes('server.arcgisonline.com')
  ) {
    event.respondWith(fetch(event.request));
    return;
  }

  // 2. Navigasi Dokumen HTML: Gunakan Network-First agar pembaruan rilis segera tampil di perangkat mobile
  if (event.request.mode === 'navigate' || (event.request.headers.get('accept') && event.request.headers.get('accept').includes('text/html'))) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone).catch(() => {}));
          }
          return networkResponse;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // 3. Aset Statis Lainnya (Font, CDN CSS, Gambar): Cache-First dengan fallback jaringan
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;

      return fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && event.request.method === 'GET') {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone).catch(() => {}));
          }
          return networkResponse;
        })
        .catch(() => {
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
        });
    })
  );
});
