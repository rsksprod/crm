// Всё приложение лежит на устройстве и открывается без сети; обновление подтягивается в фоне.
const CACHE = 'crm-web-v4';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'local.js', 'core.js', 'shim.js', 'views.js', 'schema.js', 'actions.js', 'commands.js', 'queue.js', 'stats.js', 'rules.js', 'dates.js', 'sql-wasm.js', 'sql-wasm.wasm', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const net = fetch(req, { cache: 'no-cache' }).then(async (r) => { if (r.ok) await (await caches.open(CACHE)).put(req, r.clone()); return r; });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || net));
});
