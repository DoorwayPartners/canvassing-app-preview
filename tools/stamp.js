#!/usr/bin/env node
// Canvassing App — version stamp: one version (app/config.public.js VERSION) → package.json, version.json, sw.js SHELL; and the service worker's
// ASSETS list is rebuilt from index.html's own <script>/<link> tags, so a new module can never be left out of the offline shell.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..'), APP = path.join(ROOT, 'app'), rd = f => fs.readFileSync(path.join(APP, f), 'utf8');
const ver = /VERSION:\s*'([^']+)'/.exec(rd('config.public.js'))[1], html = rd('index.html');
const local = Array.from(html.matchAll(/<(?:script[^>]*src|link[^>]*href)="([^"]+)"/g)).map(m => m[1]).filter(u => !/^https?:|config\.env\.js/.test(u));
const cdn = Array.from(html.matchAll(/(?:src|href)="(https:\/\/unpkg\.com\/[^"]+)"/g)).map(m => m[1]);
const brands = fs.readdirSync(path.join(APP, 'themes')).filter(d => !d.startsWith('_') && fs.statSync(path.join(APP, 'themes', d)).isDirectory()).flatMap(d => fs.readdirSync(path.join(APP, 'themes', d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? fs.readdirSync(path.join(APP, 'themes', d, e.name)).map(n => e.name + '/' + n) : [e.name]).map(f => 'themes/' + d + '/' + f)).filter(f => fs.existsSync(path.join(APP, f)));
const assets = Array.from(new Set(['./', 'index.html', 'manifest.webmanifest'].concat(local, brands, cdn)));
const missing = assets.filter(a => !/^https:|^\.\/$/.test(a) && !fs.existsSync(path.join(APP, a)));
if (missing.length) { console.error('stamp: files named in index.html are missing: ' + missing.join(', ')); process.exit(1); }
const hash = crypto.createHash('sha256').update(assets.filter(a => !/^https:|^\.\/$/.test(a)).map(a => fs.readFileSync(path.join(APP, a))).join('')).digest('hex').slice(0, 8);
let sw = rd('sw.js');
sw = sw.replace(/const SHELL = '[^']+';/, "const SHELL = 'ca-shell-" + ver + '-' + hash + "';").replace(/const ASSETS = \[[\s\S]*?\];/, 'const ASSETS = ' + JSON.stringify(assets) + ';');
fs.writeFileSync(path.join(APP, 'sw.js'), sw);
fs.writeFileSync(path.join(APP, 'version.json'), JSON.stringify({ version: ver, build: new Date().toISOString(), shell: hash }) + '\n');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')); pkg.version = ver; fs.writeFileSync(path.join(ROOT, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
console.log('stamp: v' + ver + ' · shell ' + hash + ' · ' + assets.length + ' offline assets');
