// Keeps the app opening with no signal: newest version when online, last saved copy when not.
const C = 'golf-4', F = ['./', 'index.html', 'style.css', 'config.js', 'courses.js', 'scoring.js', 'banter.js', 'caddy.js', 'store.js', 'map.js', 'app.js', 'icon.png', 'manifest.webmanifest',
  'vendor/supabase.js', 'vendor/mapbox-logo.svg', 'vendor/barlow-condensed-latin-600-normal.woff2', 'vendor/barlow-latin-500-normal.woff2', 'vendor/barlow-latin-700-normal.woff2'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F.map(u => new Request(u, { cache: 'no-cache' }))))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('golf-') && n !== C).map(n => caches.delete(n)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const saved = () => caches.match(e.request, { ignoreSearch: true });
  const fresh = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; });
  fresh.catch(() => {});
  const slow = new Promise(r => setTimeout(r, 2500)).then(saved).then(r => r || fresh);
  e.respondWith(Promise.race([fresh, slow]).catch(async () => await saved() || Response.error()));
});
