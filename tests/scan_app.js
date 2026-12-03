#!/usr/bin/env node
// Canvassing App 3.0 — static scan (~0.2 s, no browser). Catches the obvious mistakes before any browser test:
// every #id the code uses exists in index.html, every script tag exists + is precached, versions agree, zero inline styles / scripts, strict CSP,
// noindex, no emails / keys / Apps Script IDs in app source, no brand text hard-coded outside app/themes/*/theme.json, every tenant complete.
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), APP = path.join(ROOT, 'app');
let pass = 0, fail = 0;
const ok = (c, n, info) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (info !== undefined ? '  → ' + JSON.stringify(info).slice(0, 500) : '')); } };
const walk = d => fs.readdirSync(d).flatMap(f => { const p = path.join(d, f); return fs.statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(APP).filter(f => /\.(js|html|css|webmanifest|svg)$/.test(f) && !/server\.bundle\.js$/.test(f));
const rel = f => path.relative(APP, f), read = f => fs.readFileSync(f, 'utf8');
const html = read(path.join(APP, 'index.html')), js = files.filter(f => f.endsWith('.js'));
console.log('Canvassing App scan');
// 1. ids used by code exist
const ids = new Set(Array.from(html.matchAll(/\sid="([^"]+)"/g)).map(m => m[1]));
const dyn = new Set(['imp-undo-now', 'f-mine', 'f-others', 'f-pack', 'f-all', 'f-none', 'f-from', 'f-to', 'more-btn', 'more-row', 'd-delete']);   // created by the code itself
js.forEach(f => { for (const m of read(f).matchAll(/id="([A-Za-z][\w-]*)"/g)) ids.add(m[1]); });       // ids the code builds itself
const used = [];
js.forEach(f => { for (const m of read(f).matchAll(/DF\.\$\(\s*'#([A-Za-z][\w-]*)'/g)) used.push([rel(f), m[1]]); for (const m of read(f).matchAll(/\$\(\s*'#([A-Za-z][\w-]*)'/g)) used.push([rel(f), m[1]]); });
const missing = used.filter(([, id]) => !ids.has(id) && !dyn.has(id) && !id.endsWith('-'));
ok(!missing.length, 'every #id the code looks up exists in index.html (' + new Set(used.map(u => u[1])).size + ' ids)', Array.from(new Set(missing.map(m => m.join(' #')))));
// 2. scripts + styles exist, precached; versions agree
const tags = Array.from(html.matchAll(/<(?:script[^>]*src|link[^>]*href)="([^"]+)"/g)).map(m => m[1]).filter(u => !/^https?:|config\.env\.js/.test(u));
ok(tags.every(t => fs.existsSync(path.join(APP, t))), 'every <script>/<link> in index.html exists', tags.filter(t => !fs.existsSync(path.join(APP, t))));
const sw = read(path.join(APP, 'sw.js')), assets = JSON.parse(/const ASSETS = (\[[^\n]*\]);/.exec(sw)[1]);
ok(tags.every(t => assets.includes(t)), 'every script / style is in the offline shell (sw.js ASSETS)', tags.filter(t => !assets.includes(t)));
const ver = /VERSION:\s*'([^']+)'/.exec(read(path.join(APP, 'config.public.js')))[1], vj = JSON.parse(read(path.join(APP, 'version.json')));
ok(vj.version === ver && sw.includes("'ca-shell-" + ver + '-' + vj.shell + "'") && JSON.parse(read(path.join(ROOT, 'package.json'))).version === ver, 'one version everywhere: config = version.json = sw SHELL = package.json (' + ver + ')');
// 2b. old (v3.8 / Doorway) branding never ships: index.html, manifest, icons, and app source (the doorway theme pack is not in this repo)
const OLD = /Canvassing App by|Who.s knocking|themes\/doorway|>DP<|e31b23/i;
const oldHits = files.filter(f => !/themes[\\/]themes\.js$|^sw\.js$/.test(rel(f)) && !/\.(css|js)$/.test(f) && OLD.test(read(f))).map(rel)
  .concat(js.filter(f => !/themes[\\/]themes\.js|^sw\.js$/.test(rel(f)) && /Canvassing App by|Who.s knocking|themes\/doorway/i.test(read(f))).map(rel));
ok(!oldHits.length, 'no old Doorway branding (DP tile, "Canvassing App by Doorway Partners", "Who\'s knocking?", red #e31b23) in index.html, manifest, icons or app code', oldHits);
const ord = tags.filter(t => t.endsWith('.js')), at = n => ord.indexOf(n);
ok(at('themes/themes.js') < at('config.public.js') && at('config.public.js') < at('core/app.js') && at('core/app.js') < at('core/Brand.js') && at('demo/demo.js') < at('core/OfflineSync.js'), 'script order: brands → config → app → Brand → demo → sync');
// 3. guardrails
const code = files.filter(f => !/\.svg$/.test(f));
ok(!code.filter(f => !f.endsWith('.css') && /\sstyle\s*=|\.style\b|setAttribute\(\s*['"]style|cssText/.test(read(f))).length, 'zero inline styles (style=, .style, cssText)', code.filter(f => !f.endsWith('.css') && /\sstyle\s*=|\.style\b|cssText/.test(read(f))).map(rel));
ok(!/<script(?![^>]*\bsrc=)[^>]*>|<style[\s>]|\son[a-z]+\s*=/i.test(html), 'index.html: no inline <script>, <style> or on*= handlers');
const csp = (html.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
ok(/script-src 'self' https:\/\/unpkg\.com;/.test(csp) && !/unsafe-(inline|eval)/.test(csp) && /object-src 'none'/.test(csp), 'CSP: self + unpkg only, no unsafe-inline / eval');
ok(/<meta name="robots" content="noindex, nofollow">/.test(html), 'noindex, nofollow (preview is unlisted)');
const leaks = code.filter(f => /AKfycb|AIza[0-9A-Za-z_-]{20}|ya29\.|BEGIN [A-Z ]*PRIVATE KEY|client_secret|docs\.google\.com\/spreadsheets\/d\/|script\.google\.com\/macros\/s\//.test(read(f)));
ok(!leaks.length, 'no keys, Apps Script deploy URLs or sheet links in app source', leaks.map(rel));
const em = code.filter(f => /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.(com|net|org|io|co)\b/.test(read(f)));
ok(!em.length, 'no email addresses in app source', em.map(rel));
const brandLeak = js.filter(f => !/themes[\\/]themes\.js$/.test(f) && /Doorway|Summit Door|Greenline|Turf Signal/.test(read(f).replace(/(^|\s)\/\/\s.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')));
ok(!brandLeak.length, 'no tenant name hard-coded in app code (brand text lives in app/themes/*/theme.json only)', brandLeak.map(rel));
ok(!/Doorway|Turf Signal/.test(html.replace(/<title>[^<]*<\/title>|apple-mobile-web-app-title" content="[^"]*"|<!--[\s\S]*?-->/g, '')), 'index.html carries no tenant text outside the generated title tags');
const big = js.filter(f => read(f).split('\n').length > 300 && !/server\.bundle/.test(f));
ok(!big.length, 'every module < 300 lines', big.map(rel));
// 4. brand config complete
const ctx = { window: {} }; vm.runInNewContext(read(path.join(APP, 'themes', 'themes.js')), ctx); const B = { active: ctx.window.CA_THEMES.default, tenants: ctx.window.CA_THEMES.tenants };
const need = ['appName', 'shortName', 'company', 'initials', 'login.title', 'login.subtitle', 'colors.primary', 'colors.primaryInk', 'colors.theme', 'font.family'];
const bad = Object.keys(B.tenants).flatMap(id => need.filter(k => !k.split('.').reduce((o, p) => o && o[p], B.tenants[id])).map(k => id + '.' + k));
ok(!bad.length && B.tenants[B.active] && 'productName' in B.tenants[B.active], Object.keys(B.tenants).length + ' tenants complete; active = ' + B.active, bad);
ok(B.active === 'turfsignal' && B.tenants.turfsignal.appName === 'Turf Signal' && B.tenants.turfsignal.tagline === 'THE FIELD SALES OPERATING SYSTEM', "default web brand = 'Turf Signal' (tagline THE FIELD SALES OPERATING SYSTEM)");
ok(!B.tenants.doorway && !fs.existsSync(path.join(APP, 'themes', 'doorway')), 'the Doorway theme pack is not shipped (unknown / retired ids fall back to the default)');
const tsDir = path.join(APP, 'themes', 'turfsignal'), tsNeed = ['mark.svg', 'logo.svg', 'logo-stacked.svg', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'font/SpaceGrotesk-Bold.woff2', 'font/Inter-Regular.woff2', 'font/Inter-SemiBold.woff2'];
ok(tsNeed.every(f => fs.existsSync(path.join(tsDir, f))), 'Turf Signal brand files: logo, mark, Option B icon (192 / 512 / maskable), apple icon, self-hosted Space Grotesk + Inter', tsNeed.filter(f => !fs.existsSync(path.join(tsDir, f))));
ok(Object.keys(B.tenants.turfsignal.tokens).length >= 22 && B.tenants.turfsignal.tokens['--ts-orange'] === '#FF6B1A' && B.tenants.turfsignal.tokens['--ts-bg-navy'] === '#090D16' && B.tenants.turfsignal.tokens['--ts-blue'] === '#0EA5E9', 'Turf Signal spec tokens (--ts-*) are all there (orange #FF6B1A, navy #090D16, blue #0EA5E9)');
ok(!/<image\b|data:image\/jpe?g/.test(tsNeed.filter(f => /svg$/.test(f)).map(f => fs.readFileSync(path.join(tsDir, f), 'utf8')).join('')), 'Turf Signal logo is a clean SVG (no embedded raster)');
ok(!/style="/.test(html), 'index.html has no inline style attributes');
ok(Object.keys(B.tenants).every(id => fs.existsSync(path.join(APP, 'themes', id, 'theme.css'))), 'every tenant has its generated theme.css (run node tools/brand.js)');

// 5. QA gate (v3.9.1): colours live in theme packs. Fails on a hard-coded colour outside app/themes/**, the THEME-BASE block and the documented data palettes,
//    and on 'DP' / 'Doorway Partners' as UI text anywhere outside app/themes/**.
const stripC = t => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
const COL = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\w-])|\b(?:rgba?|hsla?)\(\s*[\d.]+[\s,]/g;
const neutral = m => /^#(?:f{3}|f{6}|f{8}|0{3}|0{6}|0{8})$/i.test(m) || /^(?:rgba?)\(\s*(?:0[\s,]+0[\s,]+0|255[\s,]+255[\s,]+255)/.test(m);
const NAMED = /(?:^|[\s:(,])(red|pink|crimson|maroon|tomato|salmon|coral|firebrick|hotpink|darkred)(?=[\s;,)!]|$)/i;
const cssBad = [];
files.filter(f => f.endsWith('.css') && !/[\\/]themes[\\/]/.test(f)).forEach(f => {
  let t = read(f); t = t.replace(/\/\*\s*THEME-BASE[\s\S]*?\/\*\s*\/THEME-BASE\s*\*\//, '');
  stripC(t).split('\n').forEach((ln, i) => { if (/--c:/.test(ln)) return;      // status palette (.dispo-X / .chip-X { --c })
    const hits = (ln.match(COL) || []).map(x => x.replace(/\s*[\d.]+[\s,]*$/, '').length ? x : x).filter(x => !neutral(x));
    const rgb = (ln.match(/\b(?:rgba?|hsla?)\([^)]*\)/g) || []).filter(x => !neutral(x));
    const hex = (ln.match(/#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\w-])/g) || []).filter(x => !neutral(x));
    if (hex.length || rgb.length || NAMED.test(ln)) cssBad.push(rel(f) + ":" + (i + 1) + " " + (hex.concat(rgb)[0] || "named colour")); }); });
ok(!cssBad.length, 'QA gate: no hard-coded colour in app CSS outside the theme files (tokens only; neutral white/black shadows allowed)', cssBad.slice(0, 12));
// JS: documented data / map-canvas palettes only (status + pin palette, map canvas + lasso, geo flags, demo roster, rep colour data)
const JS_OK = /(?:^|[\\/])(core[\\/]StatusSet\.js|map[\\/](PinStudio|MapClusters|MapEngine|MapLayers|TurfLasso|MapGeo|MapTools)\.js|import[\\/](GeoReview|GeoCore)\.js|ui[\\/](AdminRoster|Team|Leaderboard|LassoSheet|LassoActions)\.js|core[\\/](Auth|app|DataStore)\.js|config\.public\.js|config\.env\.js)$|(?:^|[\\/])(demo|themes|vendor)[\\/]|server\.bundle\.js$/;
const jsBad = [];
js.filter(f => !JS_OK.test(rel(f))).forEach(f => stripC(read(f)).split('\n').forEach((ln, i) => { const h = (ln.match(COL) || []).filter(x => !neutral(x)); if (h.length) jsBad.push(rel(f) + ':' + (i + 1) + ' ' + ln.trim().slice(0, 90)); }));
ok(!jsBad.length, 'QA gate: no hard-coded colour in app JS outside the data / map palettes (status, pins, map canvas, lasso, geo flags, demo roster)', jsBad.slice(0, 12));
const dpBad = files.filter(f => /\.(js|html|css|webmanifest)$/.test(f) && !/[\\/](themes|vendor|demo)[\\/]|server\.bundle\.js$|[\\/]sw\.js$|config\.(public|env)\.js$/.test(f)).filter(f => /\bDP\b|Doorway Partners/.test(stripC(read(f)).replace(/<!--[\s\S]*?-->/g, ''))).map(rel);
ok(!dpBad.length, "QA gate: no 'DP' tile / 'Doorway Partners' brand text anywhere in the UI code (brand text lives in theme packs only)", dpBad);
// theme packs: map tokens, template, sample partner, KIM-34 default
const rowsSrc = read(path.join(APP, 'core', 'StatusSet.js')), ROWS = Array.from(rowsSrc.matchAll(/\['([A-Z0-9_]+)', '[^']*', '[^']*', '(#[0-9a-fA-F]{6})'/g));
const tsPin = (B.tenants.turfsignal.map || {}).pin || {};
ok(ROWS.length === 21 && ROWS.every(m => (tsPin[m[1]] || '').toLowerCase() === m[2].toLowerCase()) && Object.keys(tsPin).length === ROWS.length, 'Turf Signal map.pin.* = the approved KIM-34 pin colours exactly (21 statuses); map.cluster = @primary (orange)', ROWS.filter(m => (tsPin[m[1]] || '').toLowerCase() !== m[2].toLowerCase()).map(m => m[1]));
ok(B.tenants.turfsignal.map.cluster === '@primary' && /--map-cluster: var\(--ts-orange\)/.test(read(path.join(APP, 'themes', 'turfsignal', 'theme.css'))), 'cluster bubbles resolve to the Turf Signal orange token (--map-cluster)');
ok(B.tenants['partner-demo'] && /--map-cluster: #22c55e|--map-cluster: #22c55e/i.test(read(path.join(APP, 'themes', 'partner-demo', 'theme.css'))) && B.tenants['partner-demo'].map.pin.NEW !== tsPin.NEW, 'sample partner-demo pack overrides map.cluster + a pin colour');
const tpl = path.join(APP, 'themes', '_template'), tplJ = fs.existsSync(path.join(tpl, 'theme.json')) ? JSON.parse(read(path.join(tpl, 'theme.json'))) : null, tplR = fs.existsSync(path.join(tpl, 'README.md')) ? read(path.join(tpl, 'README.md')) : '';
ok(tplJ && !B.tenants._template && Object.keys(tplJ.colors).every(k => tplR.includes('colors.' + k)) && Object.keys(tplJ.map.pin).length === 21 && ROWS.every(m => tplR.includes('map.pin.' + m[1])) && tplR.includes('map.cluster') && tplR.includes('map.lasso'), '_template pack: theme.json + README list every colour token, map.cluster, map.lasso and all 21 map.pin.<status> tokens (and is not shipped as a pack)');
ok(B.tenants['partner-demo'] && B.tenants['partner-demo'].hud === false && /Ridgeline/.test(B.tenants['partner-demo'].appName), 'sample partner-demo pack present (Ridgeline Field, green)');
// map.lasso, retired packs, copy, and sources that must not return
const HEX6 = /^#[0-9a-fA-F]{6}$/, atok = /^@[a-zA-Z0-9]+$/;
ok(Object.keys(B.tenants).every(id => HEX6.test((B.tenants[id].map || {}).lasso || '') || atok.test((B.tenants[id].map || {}).lasso || '')) && /--map-lasso:/.test(read(path.join(APP, 'themes', 'turfsignal', 'theme.css'))) && (B.tenants.turfsignal.map || {}).lasso === '@primary' && !/#e31b23/.test(read(path.join(APP, 'map', 'MapEngine.js'))), 'every theme pack has map.lasso (@primary in Turf Signal = the brand / cluster token) and MapEngine never hard-codes the old lasso red', Object.keys(B.tenants).filter(id => !((B.tenants[id].map || {}).lasso)));
const seatsJson = JSON.parse(read(path.join(APP, 'config', 'copy', 'en', 'seats.json'))), seatsJs = read(path.join(APP, 'config', 'copy.js'));
ok(seatsJson.askAdmin === 'contact your workspace admin' && seatsJson.setByAdmin === 'is set by your workspace admin' && seatsJs.includes(seatsJson.askAdmin) && seatsJs.includes(seatsJson.setByAdmin) && !/ask Doorway|set by Doorway|ask your admin/.test(seatsJs + JSON.stringify(seatsJson)), 'seat-limit copy lives in config/copy/en/seats.json and says "contact your workspace admin"');
const doorCopy = files.filter(f => /\.(js|html)$/.test(f) && !/[\\/](themes|vendor|demo)[\\/]|server\.bundle\.js$|[\\/]sw\.js$/.test(f)).filter(f => /ask Doorway|set by Doorway/.test(read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1')));
ok(!doorCopy.length, "no 'ask Doorway' / 'set by Doorway' in app UI copy", doorCopy.map(rel));
const gs = fs.existsSync(path.join(ROOT, 'server')) ? fs.readdirSync(path.join(ROOT, 'server')).filter(f => /\.gs$/.test(f)) : [];
ok(!gs.length, 'no Apps Script server/*.gs in this repo (those files stay in doorway-field)', gs);
ok(!fs.existsSync(path.join(APP, 'themes', 'doorway')) && !Object.prototype.hasOwnProperty.call(B.tenants, 'doorway') && !fs.readdirSync(path.join(APP, 'themes')).includes('doorway'), 'no app/themes/doorway pack on disk or in CA_THEMES');

console.log('\n' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
