// Canvassing App 3.0 — shared mobile browser harness for the e2e specs (each spec = its own browser + server, so specs run in parallel).
// Serves preview-site/ (the exact files the preview publishes: DEMO on, fake data, the real server code in the browser). Network stubbed:
// MapLibre from node_modules, map tiles = 1-px PNG, no geocoder. Phone = iPhone 13 (390 × 844). Screenshots → /workspace/canvassing-app-screens.
const fs = require('fs'), path = require('path'), http = require('http');
const ROOT = path.resolve(__dirname, '..', '..'), SITE = path.join(ROOT, 'preview-site'), ML = path.join(ROOT, 'node_modules', 'maplibre-gl', 'dist');
const SHOTS = process.env.CA_SHOTS || '/workspace/canvassing-app-screens';
const TILE = fs.readFileSync(path.join(__dirname, 'tile.png')), PNG0 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAAABJRU5ErkJggg==', 'base64');
let pass = 0, fail = 0;
const ok = (c, n, info) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (info !== undefined ? '  → ' + JSON.stringify(info).slice(0, 500) : '')); } };
function serve() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
  return new Promise(res => { const srv = http.createServer((req, resp) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    const f = path.join(SITE, p); if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { resp.writeHead(404); return resp.end(); }
    resp.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(resp);
  }).listen(0, '127.0.0.1', () => res(srv)); });
}
const reach = () => new Promise(res => { const q = require('https').get('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/15/12451/6247', { timeout: 4000 }, r => { r.resume(); res(r.statusCode === 200); }); q.on('error', () => res(false)); q.on('timeout', () => { q.destroy(); res(false); }); });
async function start(name, opts) {
  opts = opts || {};
  console.log('Canvassing App e2e · ' + name);
  if (!fs.existsSync(path.join(SITE, 'index.html'))) throw new Error('run bash tools/ship.sh build first');
  fs.mkdirSync(SHOTS, { recursive: true });
  const { chromium, devices } = require('playwright');
  const LIVE = process.env.CA_LIVE_URL;   // CA_LIVE_URL=https://… runs the same specs against the published preview (real unpkg MapLibre, no local server)
  const srv = LIVE ? { close() {} } : await serve(), base = LIVE || 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext(Object.assign({}, devices['iPhone 13'], { serviceWorkers: 'block', permissions: opts.noGeo ? [] : ['geolocation'], geolocation: { latitude: 39.6105, longitude: -104.7759 }, acceptDownloads: true }));
  if (!LIVE) await context.route('https://unpkg.com/maplibre-gl@4.7.1/dist/*', r => r.fulfill({ path: path.join(ML, path.basename(new URL(r.request().url()).pathname)) }));
  const real = process.env.CA_REAL_TILES === '0' ? false : await reach();   // real imagery when the box is online, else a patterned stand-in tile (never blank)
  console.log('  map tiles: ' + (real ? 'real (Esri)' : 'stand-in pattern'));
  if (!real) await context.route(/arcgisonline\.com|nationalmap\.gov|google\.com|openfreemap\.org|nominatim/, r => {   // CA_REAL_TILES=1: real map imagery for screenshots
    const u = r.request().url();
    if (/openfreemap\.org\/styles/.test(u)) return r.fulfill({ json: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#eef0ea' } }] } });
    if (/nominatim/.test(u)) return r.fulfill({ json: {}, headers: { 'access-control-allow-origin': '*' } });
    return r.fulfill({ body: TILE, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } });
  });
  await context.addInitScript(OPT => { window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
    if (!OPT.install && !localStorage.getItem('df.installDismissed')) localStorage.setItem('df.installDismissed', String(Date.now())); if (OPT.permState && navigator.permissions) { const q = navigator.permissions.query.bind(navigator.permissions); navigator.permissions.query = d => d && d.name === 'geolocation' ? Promise.resolve({ state: OPT.permState, onchange: null }) : q(d); }
    if (OPT.countGeo) { window.__geo = 0; ['getCurrentPosition', 'watchPosition'].forEach(k => { const o = navigator.geolocation[k].bind(navigator.geolocation); navigator.geolocation[k] = function () { window.__geo++; return o.apply(null, arguments); }; }); } }, { install: !!opts.install, countGeo: !!opts.countGeo, permState: opts.permState || '' });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e && e.stack || e)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|404|net::ERR/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.goto(base);
  const shot = async (file, el) => {
    await settle(page); await visual(page, ok, file);
    const p = path.join(SHOTS, file); await (el ? page.locator(el).screenshot({ path: p }) : page.screenshot({ path: p })); return p; };
  const done = async () => {
    ok(!errors.length, 'no page errors', errors.slice(0, 5));
    ok(!(await page.evaluate(() => window.__csp.length)), 'no CSP violations', await page.evaluate(() => window.__csp));
    await browser.close(); srv.close();
    console.log('\n' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0);
  };
  return { page, context, browser, base, errors, ok, shot, done };
}
// wait until the map has drawn: tiles loaded + idle (only when the map is on screen)
async function settle(page) {
  await page.evaluate(() => new Promise(res => { const m = window.DF && DF.map && DF.map.instance; if (!m || !DF.$('#view-map').classList.contains('active')) return setTimeout(res, 250);
    const t0 = Date.now(), tick = () => (m.loaded() && m.areTilesLoaded() && !m.isMoving()) || Date.now() - t0 > 15000 ? setTimeout(res, 400) : setTimeout(tick, 150); tick(); }));
}
// automatic visual checks, run before every screenshot: horizontal overflow, elements outside the phone, clipped text, blank map, no pins
async function visual(page, ok, label) {
  const r = await page.evaluate(() => {
    const W = innerWidth, vis = el => { const b = el.getBoundingClientRect(), cs = getComputedStyle(el); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('[hidden]') && +cs.opacity > 0; };
    const scrolls = el => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth) return true; } return false; };
    const open = Array.from(document.querySelectorAll('.view.active, .modal.open, #card.open, .topbar, .tabs, #me-name')).filter(vis);
    const out = [], clip = [];
    open.forEach(root => root.querySelectorAll('*').forEach(el => {
      if (!vis(el) || el.closest('.maplibregl-map, .maplibregl-ctrl, svg, .toast') || el.matches('.sr, option')) return;
      const b = el.getBoundingClientRect(), id = el.id || el.className && String(el.className).slice(0, 30) || el.tagName;
      if ((b.right > W + 1 || b.left < -1) && !scrolls(el) && !el.closest('.modal:not(.open)')) out.push(el.tagName + '#' + id + ' ' + Math.round(b.left) + '..' + Math.round(b.right));
      const cs = getComputedStyle(el);
      if (/^(BUTTON|TH|TD|H1|H2|H3|LABEL|SPAN|A|P)$/.test(el.tagName) && el.scrollWidth > el.clientWidth + 2 && /hidden|clip/.test(cs.overflowX) && !el.hasAttribute('data-clip-ok')) clip.push(el.tagName + ' "' + el.textContent.trim().slice(0, 24) + '"');
    }));
    document.querySelectorAll('[data-fit]').forEach(el => { if (vis(el) && el.scrollWidth > el.clientWidth + 1) clip.push('table cut off at right: ' + (el.querySelector('th') ? el.querySelector('th').textContent : el.id)); });   // tables marked data-fit must fit the phone
    const m = window.DF && DF.map && DF.map.instance, mapOn = !!m && !!DF.$('#view-map.active');
    return { sw: document.scrollingElement.scrollWidth, W, out: out.slice(0, 6), clip: clip.slice(0, 6), mapOn, pins: mapOn ? m.queryRenderedFeatures().length : -1, zoom: mapOn ? m.getZoom() : 0, doors: window.DF && DF.sync ? DF.sync.all().length : 0 };
  });
  ok(r.sw <= r.W, label + ': no horizontal page overflow (' + r.sw + ' ≤ ' + r.W + ')');
  ok(!r.out.length, label + ': nothing outside the phone screen', r.out);
  ok(!r.clip.length, label + ': no clipped text', r.clip);
  if (r.mapOn) {
    ok(r.doors < 2 || r.zoom >= 9, label + ': map is framed on the doors, not the whole country (zoom ' + (r.zoom && r.zoom.toFixed(1)) + ')');
    ok(r.doors === 0 || r.pins > 0, label + ': demo doors drawn as pins / clusters on the map (' + r.pins + ' features)');
    const png = await page.screenshot({ clip: { x: 0, y: 0, width: r.W, height: 80 } }), full = await page.screenshot();
    const stat = await page.context().newPage().then(async q => { const v = await q.evaluate(async b64 => { const img = new Image(); await new Promise(res => { img.onload = res; img.src = 'data:image/png;base64,' + b64; });
      const c = document.createElement('canvas'); c.width = 60; c.height = 60; const g = c.getContext('2d'); g.drawImage(img, 0, img.height * 0.28, img.width, img.height * 0.3, 0, 0, 60, 60);   // map strip above the card / buttons
      const d = g.getImageData(0, 0, 60, 60).data, seen = new Set(); let n = 0, mean = 0, ss = 0; for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; n++; mean += l; ss += l * l; seen.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)); }
      mean /= n; return { sd: Math.sqrt(ss / n - mean * mean), colors: seen.size, mean }; }, full.toString('base64')); await q.close(); return v; });
    ok(stat.colors > 6 && stat.sd > 3, label + ': map shows imagery (not blank white / grey): ' + stat.colors + ' colors, sd ' + stat.sd.toFixed(1), stat);
  }
}
async function signIn(page, id, pin) {
  await page.waitForSelector('#modal-signin.open', { timeout: 20000 });
  await page.selectOption('#signin-name', id);
  await page.fill('#signin-pin', pin);
  await page.click('#signin-form button[type="submit"]');
  await page.waitForFunction(() => window.DF && DF.ready && DF.map && DF.map.ready, null, { timeout: 30000 });
  await page.waitForFunction(() => DF.sync.all().length >= 1, null, { timeout: 20000 }).catch(() => {});
}
const flush = page => page.evaluate(async () => { for (let i = 0; i < 20 && (DF.sync.queueSize() || i === 0); i++) { await DF.sync.flush(); if (DF.sync.queueSize()) await new Promise(r => setTimeout(r, 250)); } return DF.sync.queueSize(); });   // until the outbox is empty
const pickDoor = (page, id) => page.evaluate(i => DF.bus.emit('pin:selected', i), id);
const tab = (page, name) => page.click('.tabs [data-tab="' + name + '"]');
module.exports = { start, settle, visual, signIn, flush, pickDoor, tab, ok, SITE, SHOTS };
