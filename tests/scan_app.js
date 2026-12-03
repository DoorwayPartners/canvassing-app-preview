#!/usr/bin/env node
// Canvassing App 3.0 — static scan (~0.2 s, no browser). Catches the obvious mistakes before any browser test:
// every #id the code uses exists in index.html, every script tag exists + is precached, versions agree, zero inline styles / scripts, strict CSP,
// noindex, no emails / keys / Apps Script IDs in app source, no brand text hard-coded outside brand/brands.js, every tenant complete.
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
const ord = tags.filter(t => t.endsWith('.js')), at = n => ord.indexOf(n);
ok(at('brand/brands.js') < at('config.public.js') && at('config.public.js') < at('core/app.js') && at('core/app.js') < at('core/Brand.js') && at('demo/demo.js') < at('core/OfflineSync.js'), 'script order: brands → config → app → Brand → demo → sync');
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
const brandLeak = js.filter(f => !/brand[\\/]brands\.js$/.test(f) && /Doorway|Summit Door|Greenline|Turf Signal/.test(read(f).replace(/(^|\s)\/\/\s.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')));
ok(!brandLeak.length, 'no tenant name hard-coded in app code (brand text lives in brand/brands.js only)', brandLeak.map(rel));
ok(!/Doorway|Turf Signal/.test(html.replace(/<title>[^<]*<\/title>|apple-mobile-web-app-title" content="[^"]*"|<!--[\s\S]*?-->/g, '')), 'index.html carries no tenant text outside the generated title tags');
const big = js.filter(f => read(f).split('\n').length > 300 && !/server\.bundle/.test(f));
ok(!big.length, 'every module < 300 lines', big.map(rel));
// 4. brand config complete
const ctx = { window: {} }; vm.runInNewContext(read(path.join(APP, 'brand', 'brands.js')), ctx); const B = ctx.window.CA_BRANDS;
const need = ['appName', 'shortName', 'company', 'initials', 'login.title', 'login.subtitle', 'colors.primary', 'colors.primaryInk', 'colors.theme', 'font.family'];
const bad = Object.keys(B.tenants).flatMap(id => need.filter(k => !k.split('.').reduce((o, p) => o && o[p], B.tenants[id])).map(k => id + '.' + k));
ok(!bad.length && B.tenants[B.active] && 'productName' in B.tenants[B.active], Object.keys(B.tenants).length + ' tenants complete; active = ' + B.active, bad);
ok(B.active === 'turfsignal' && B.tenants.turfsignal.appName === 'Turf Signal' && B.tenants.turfsignal.tagline === 'THE FIELD SALES OPERATING SYSTEM', "default web brand = 'Turf Signal' (tagline THE FIELD SALES OPERATING SYSTEM)");
ok(B.tenants.doorway && B.tenants.doorway.appName === 'Canvassing App by Doorway Partners', "the Doorway tenant is still there (switchable in the preview)");
const tsDir = path.join(APP, 'brand', 'turfsignal'), tsNeed = ['mark.svg', 'logo.svg', 'logo-stacked.svg', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'font/SpaceGrotesk-Bold.woff2', 'font/Inter-Regular.woff2', 'font/Inter-SemiBold.woff2'];
ok(tsNeed.every(f => fs.existsSync(path.join(tsDir, f))), 'Turf Signal brand files: logo, mark, Option B icon (192 / 512 / maskable), apple icon, self-hosted Space Grotesk + Inter', tsNeed.filter(f => !fs.existsSync(path.join(tsDir, f))));
ok(Object.keys(B.tenants.turfsignal.tokens).length >= 22 && B.tenants.turfsignal.tokens['--ts-orange'] === '#FF6B1A' && B.tenants.turfsignal.tokens['--ts-bg-navy'] === '#090D16' && B.tenants.turfsignal.tokens['--ts-blue'] === '#0EA5E9', 'Turf Signal spec tokens (--ts-*) are all there (orange #FF6B1A, navy #090D16, blue #0EA5E9)');
ok(!/<image\b|data:image\/jpe?g/.test(tsNeed.filter(f => /svg$/.test(f)).map(f => fs.readFileSync(path.join(tsDir, f), 'utf8')).join('')), 'Turf Signal logo is a clean SVG (no embedded raster)');
ok(!/style="/.test(html), 'index.html has no inline style attributes');
ok(Object.keys(B.tenants).every(id => fs.existsSync(path.join(APP, 'brand', id, 'theme.css'))), 'every tenant has its generated theme.css (run node tools/brand.js)');
console.log('\n' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
