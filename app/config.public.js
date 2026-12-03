// Canvassing App — public app config (config.public.js). No secrets, no Drive/Sheet/Script IDs, no emails. Public tile URLs only.
// Change labels, buttons, statuses, sale fields and features HERE (one file), then run `bash tools/ship.sh preview`. Branding lives in brand/brands.js.
// Runtime endpoints come from config.env.js (persistent, never in a zip, loaded first): only the ENV_KEYS below are taken from it.
window.DF_CONFIG = (function () {
  const ENV_KEYS = ['API_URL', 'ORG_ID', 'BASEMAP', 'IMAGERY', 'BRAND', 'DEMO'], src = window.DF_ENV || {}, env = {};
  ENV_KEYS.forEach(k => { if (typeof src[k] === 'string') env[k] = src[k]; });   // whitelist: config.env.js can never inject a roster
  try { if (env.API_URL) localStorage.setItem('df.env_api', env.API_URL); else { const last = localStorage.getItem('df.env_api'); if (/^https:\/\//.test(last || '')) env.API_URL = last; } } catch (e) { /* private mode */ }
  return Object.assign({
  VERSION: '3.9.1',
  ORG_ID: 'default',
  DB_NAME: 'canvassing_app',     // IndexedDB name on the phone
  API_URL: '',                 // stays blank here: the Sync URL lives in config.env.js ('demo' = the in-browser preview backend with fake data)
  DEMO: '',                    // 'on' = preview build: fake data + the real server code running in the browser (app/demo/)
  BRAND: '',                   // tenant id from brand/brands.js (blank = brands.js active)
  FIXTURE_URL: '',             // tests/dev only
  SUPABASE: { URL: 'https://hbxwuohcguaymnioodvu.supabase.co', KEY: 'sb_publishable_NdC_pU-kiVTbqd8bTjWYgA_hhbsvFUY' },   // Supabase DEMO project (opt-in: ?backend=supabase). PUBLIC by design: the publishable key only reaches what RLS allows. No service-role key, ever.
  SUPABASE_LIVE: { URL: 'https://iuuzdxbpwisnseayexlc.supabase.co', KEY: 'sb_publishable_SJUD95zmfF7XxFGK7L0UTg_0c3uLLSi' },   // Supabase LIVE project 'turf-signal-live' (?backend=live). PUBLIC key by design (RLS). Empty of demo data; real companies only.
  BASEMAP: 'esri',
  IMAGERY: 'esri',
  DEFAULT_MODE: 'hybrid',
  IMPORT_GATES: 'on',          // 2.1: CSV import goes TEST_10 → confirm → batches of ≤ 1,500; rows with an address but no GPS are held as NEEDS_GEOCODE ('off' only in old tests)
  FLUSH_EVERY_MS: 120000,      // batched push: after this long with taps waiting (also on screen-off / app-hide and every app open); 2.1: ±25% jitter
  PULL_EVERY_MS: 300000,       // 2.1: pull-only sync while nothing is queued (foreground only; slower when quiet or when the server is slow)
  SYNC_JITTER: 0.25,           // 2.1: random spread on every sync delay so 200+ phones never line up
  DAILY_GOAL: 2,               // 3.9: 'My Today' benchmark = closes per day (Optional Target: N-a-day). Change it here.
  UNDO_MS: 5000,
  NEXT_DELAY_MS: 450,          // auto-next: pause after a status before the next door opens
  // ---- the door card: 5 big buttons (NH = Not Home, counts up NH1 → NH2 → NH3 on its own) + grouped More outcomes ----
  BUTTONS: ['NH', 'NI', 'GB', 'APPT', 'SOLD'],     // v3.2: the top 5 outcomes = the big colour grid (Not Home, Not Interested, Go Back, Appointment Set, Fiber Slap!)
  GROUPS: [                                         // everything else, grouped under "More outcomes" (codes: core/StatusSet.js)
    { key: 'nocontact', label: 'No Contact', codes: ['CELL', 'PVL', 'APPT_MISS'] },
    { key: 'pitched', label: 'Pitched', codes: ['P_GB', 'WRL', 'WRM'] },
    { key: 'closed', label: 'Closed', codes: ['CST', 'WCUST', 'CDSL', 'NQ'] },
    { key: 'other', label: 'Other', codes: ['NEW', 'CCI', 'NREL', 'EREL'] }
  ],
  API_BASE: '',   // base URL shown in Connect > Try it (the public sync/API address); empty = this site's own address
  FEATURES: { autoNext: true, lockNorth: false, routes: true, pinEditor: true, export: true, connect: true },
  CAMPAIGNS: ['Leads'],        // one list in the stripped app (the field stays on every lead for later multi-list use)
  DEFAULT_CAMPAIGN: 'Leads',
  SMS_TEMPLATE: 'Hey {first}, I stopped by on {street} today — text me back when you have 2 minutes!',
  // Public seed only: generic roles. Real names / PINs are entered in Team (saved on the phone + synced through the private Sync endpoint).
  ROSTER: [
    { id: 'owner', name: 'Owner', role: 'Owner', team: 'Leadership', campaigns: ['*'], color: '#2f80ed' },
    { id: 'manager-1', name: 'Manager 1', role: 'Manager', team: 'Team 1', campaigns: ['*'], color: '#9b51e0' },
    { id: 'agent-1', name: 'Agent 1', role: 'Agent', team: 'Team 1', campaigns: ['*'], color: '#00a3a3' }
  ],
  SOLD_FIELDS: [
    { key: 'customer_name', label: 'Customer name', type: 'text', required: true },
    { key: 'phone', label: 'Phone', type: 'tel', required: true },
    { key: 'install_date', label: 'Install date (optional)', type: 'date', required: false }
  ],
  ROUTE_MAX_STOPS: 23,
  GEOCODE_URL: 'https://nominatim.openstreetmap.org/reverse',
  SEARCH_URL: 'https://nominatim.openstreetmap.org/search',      // street / town jump: only when the rep taps Search Town/Street   // free OSM reverse geocoder: light use only (1 request/s, cached)
  TILES: {
    google: 'https://mt{s}.google.com/vt/lyrs={lyrs}&x={x}&y={y}&z={z}&scale=2',   // y hybrid | m street | s satellite; scale=2 = retina tiles
    googleAttr: 'Map data © Google',
    esri: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    esriAttr: 'Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    esriRoads: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
    esriPlaces: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    esriRefAttr: 'Labels © Esri, HERE, Garmin, OpenStreetMap contributors',
    usgs: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}',
    usgsAttr: 'USDA, USGS The National Map: Orthoimagery',
    streetStyle: 'https://tiles.openfreemap.org/styles/liberty',
    vector: 'https://tiles.openfreemap.org/planet',
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    font: 'Noto Sans Regular',
    vectorAttr: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }
}, env, window.DF_CONFIG_OVERRIDE || {});
})();
