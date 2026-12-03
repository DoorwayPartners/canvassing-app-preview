// Canvassing App 3.0 (from Doorway Field 2.0) — service worker (SHELL + ASSETS written by tools/stamp.js): app shell offline (cache-first), viewed map tiles cached at runtime (capped),
// API calls never cached. Background Sync (Android/Chrome only) just asks the open page to flush; iPhone flushes on open.
const SHELL = 'ca-shell-3.9.1-dfd27e24';
const TILES = 'ca-tiles-1';
const TILE_CAP = 3000;   // viewed tiles only (re-panning turf = 0 data); no bulk pre-download (OpenFreeMap / Esri terms). Google tiles: browser HTTP cache only (Google terms)
let puts = 0;
const ASSETS = ["./","index.html","manifest.webmanifest","themes/turfsignal/icon.svg","themes/turfsignal/apple-touch-icon.png","styles.css","styles-v2.css","canvass.css","door.css","import/geo.css","map-layers.css","ui-layout.css","themes/turfsignal/theme.css","themes/themes.js","config.public.js","config/copy.js","core/app.js","core/DataStore.js","core/Power.js","core/Brand.js","demo/gas_browser.js","demo/server.bundle.js","demo/doors.js","demo/demo_statuses.js","demo/demo.js","core/StatusSet.js","import/GeoCore.js","import/Geocoders.js","import/CsvFormat.js","import/GeoImport.js","import/ImportGates.js","import/GeoBridge.js","core/OfflineSync.js","core/Auth.js","map/MapEngine.js","map/GpsTracker.js","map/TurfLasso.js","map/MapTools.js","ui/DoorGrid.js","map/MapGeo.js","map/MapLayers.js","map/MapClusters.js","map/LocateTurf.js","ui/MapFilterBar.js","ui/BottomCard.js","ui/FilterDrawer.js","ui/LassoSheet.js","ui/LassoActions.js","ui/QuickAdd.js","ui/TopTabs.js","ui/ListView.js","ui/Leaderboard.js","ui/TodayHud.js","ui/LeadImport.js","ui/Export.js","ui/Team.js","ui/Settings.js","ui/AdminRoster.js","ui/Connect.js","ui/AccessForm.js","ui/AccessCampaigns.js","ui/Access.js","ui/Platform.js","map/PinStudio.js","map/PinDrop.js","ui/CardPlus.js","ui/FollowUps.js","ui/MeSheet.js","import/GeoReview.js","core/Pwa.js","themes/greenline/icon.svg","themes/greenline/logo.svg","themes/greenline/theme.css","themes/greenline/theme.json","themes/partner-demo/icon.svg","themes/partner-demo/logo-stacked.svg","themes/partner-demo/mark.svg","themes/partner-demo/theme.css","themes/partner-demo/theme.json","themes/summit/icon.svg","themes/summit/logo.svg","themes/summit/theme.css","themes/summit/theme.json","themes/turfsignal/favicon-32.png","themes/turfsignal/font/Inter-Regular.woff2","themes/turfsignal/font/Inter-SemiBold.woff2","themes/turfsignal/font/SpaceGrotesk-Bold.woff2","themes/turfsignal/icon-192.png","themes/turfsignal/icon-512.png","themes/turfsignal/icon-maskable-512.png","themes/turfsignal/icon-maskable.svg","themes/turfsignal/logo-mono-black.svg","themes/turfsignal/logo-mono-white.svg","themes/turfsignal/logo-stacked-mono-black.svg","themes/turfsignal/logo-stacked-mono-white.svg","themes/turfsignal/logo-stacked.svg","themes/turfsignal/logo.svg","themes/turfsignal/mark-mono-black.svg","themes/turfsignal/mark-mono-white.svg","themes/turfsignal/mark.svg","themes/turfsignal/theme.json","themes/turfsignal/wordmark.svg","https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css","https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"];
const TILE_HOSTS = ['server.arcgisonline.com', 'basemap.nationalmap.gov', 'tiles.openfreemap.org'];

self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' }))).then(() => c.add('config.env.js').catch(() => {}))).then(() => self.skipWaiting())); });   // fresh files (no HTTP cache); endpoints survive SW updates
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== TILES).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - TILE_CAP; i++) await cache.delete(keys[i]);
}
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;                                   // API POSTs go straight to the network
  if (TILE_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) { c.put(req, res.clone()); if (++puts % 50 === 0) trim(c); }   // trim every 50 writes, not every tile
      return res;
    }).catch(() => caches.match(req)));
    return;
  }
  if (url.origin === location.origin && url.pathname.endsWith('/version.json')) { e.respondWith(fetch(req, { cache: 'no-store' })); return; }   // release check: never cached
  if (url.origin === location.origin && url.pathname.endsWith('/config.env.js')) {      // endpoints: network-first so a changed Sync URL applies at once
    e.respondWith(fetch(req).then(res => { if (res.ok) caches.open(SHELL).then(c => c.put(req, res.clone())); return res; }).catch(() => caches.match(req)));
    return;
  }
  if (url.origin === location.origin || url.hostname === 'unpkg.com') {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok && url.origin === location.origin) caches.open(SHELL).then(c => c.put(req, res.clone()));
      return res;
    })).catch(() => caches.match('index.html')));
  }
});
self.addEventListener('sync', e => {
  if (e.tag === 'df-flush') e.waitUntil(self.clients.matchAll().then(cs => cs.forEach(c => c.postMessage('df-flush'))));
});
