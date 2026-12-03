#!/usr/bin/env node
// Canvassing App — theme-pack builder. Reads every pack in app/themes/<id>/theme.json (folders starting with _ are templates, skipped) + app/themes/index.json (default pack)
// and writes: app/themes/themes.js (window.CA_THEMES, what the app loads), per pack theme.css (+ icon.svg / logo.svg for packs without hand-made ones); for the default pack
// (or --theme <id>): app/manifest.webmanifest + index.html <title> / theme-color / apple title / icon links. Idempotent. Docs: app/themes/_template/README.md
const fs = require('fs'), path = require('path'), vm = require('vm');
const APP = path.join(__dirname, '..', 'app'), arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
const TH = path.join(APP, 'themes'), IDX = JSON.parse(fs.readFileSync(path.join(TH, 'index.json'), 'utf8'));
const B = { default: IDX.default, tenants: {} };
fs.readdirSync(TH).filter(d => !d.startsWith('_') && fs.existsSync(path.join(TH, d, 'theme.json'))).sort().forEach(d => { B.tenants[d] = JSON.parse(fs.readFileSync(path.join(TH, d, 'theme.json'), 'utf8')); });
const active = arg('--theme') || arg('--brand') || B.default;
if (!B.tenants[active]) { console.error('unknown theme pack ' + active); process.exit(1); }
const REQ = ['appName', 'shortName', 'company', 'initials', 'logoMark', 'login', 'colors', 'font'];
Object.keys(B.tenants).forEach(id => { const t = B.tenants[id], miss = REQ.filter(k => t[k] === undefined).concat(['primary', 'primaryInk', 'ink', 'muted', 'line', 'bg', 'soft', 'theme'].filter(k => !(t.colors && t.colors[k])).map(k => 'colors.' + k));
  if (miss.length) { console.error('theme pack ' + id + ' is missing: ' + miss.join(', ')); process.exit(1); } });
const HEX = /^#[0-9a-fA-F]{6}$/, CODES = (fs.readFileSync(path.join(APP, 'core', 'StatusSet.js'), 'utf8').match(/\['[A-Z0-9_]+', '[^']*', '[^']*', '#/g) || []).map(x => x.slice(2, x.indexOf("'", 2)));
Object.keys(B.tenants).forEach(id => { const m = B.tenants[id].map || {}, bad = [];          // map tokens: map.cluster (a #hex or @token) and map.pin.<STATUS CODE> (#hex)
  if (m.cluster !== undefined && !HEX.test(m.cluster) && !/^@[a-zA-Z0-9]+$/.test(m.cluster)) bad.push('map.cluster');
  if (m.lasso !== undefined && !HEX.test(m.lasso) && !/^@[a-zA-Z0-9]+$/.test(m.lasso)) bad.push('map.lasso');
  Object.keys(m.pin || {}).forEach(k => { if (!CODES.includes(k)) bad.push('map.pin.' + k + ' (unknown status code)'); else if (!HEX.test(m.pin[k])) bad.push('map.pin.' + k); });
  if (bad.length) { console.error('theme pack ' + id + ' has bad map tokens: ' + bad.join(', ')); process.exit(1); } });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MARKS = {
  door: c => `<rect x="38" y="24" width="52" height="80" rx="6" fill="${c}"/><circle cx="78" cy="66" r="5" fill="#fff"/>`,
  house: c => `<path d="M64 22 104 56v48H24V56z" fill="${c}"/><rect x="54" y="74" width="20" height="30" rx="3" fill="#fff"/>`,
  pin: c => `<path d="M64 18c-20 0-34 15-34 34 0 26 34 58 34 58s34-32 34-58c0-19-14-34-34-34z" fill="${c}"/><circle cx="64" cy="52" r="12" fill="#fff"/>`
};
const icon = t => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#ffffff"/>${MARKS[t.iconMark || t.logoMark] ? MARKS[t.iconMark || t.logoMark](t.colors.primary) : ''}</svg>\n`;
const logo = t => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="${t.colors.primary}"/>` +
  `<text x="64" y="80" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="48" font-weight="700" fill="${t.colors.primaryInk}">${esc(t.initials)}</text></svg>\n`;
const TOK = { surface: '--surface', glass: '--glass', fill: '--fill', tintRed: '--tint-red', tintWarn: '--tint-warn', tintInfo: '--tint-info', tintOk: '--tint-ok', onWarn: '--on-warn', onInfo: '--on-info', onOk: '--on-ok', onBad: '--on-bad',
  toastBg: '--toast-bg', accent2: '--accent2', accent2Bright: '--accent2-bright', accent2Deep: '--accent2-deep', accentDeep: '--accent-deep', amber: '--amber', grad: '--grad', field: '--field', danger: '--danger',
  ok: '--ok', info: '--info', info2: '--info2', warn: '--warn', draw: '--draw', hot: '--hot', idle: '--idle', toastAction: '--toast-action', dangerLine: '--danger-line', mapBg: '--map-bg', mapPack: '--map-pack', mapComp: '--map-comp', topo: '--topo' };   // optional theme tokens (defaults live in styles.css)
const al = (t, k) => (t.alias && t.alias[k]) ? 'var(' + t.alias[k] + ')' : t.colors[k];      // a brand may alias a colour to one of its own tokens (turfsignal: --ts-*), so components never hard-code a value
const mapTok = (t, k, fallback) => { const c = (t.map || {})[k]; return !c ? fallback : c[0] === '@' ? al(t, c.slice(1)) : c; };      // map.cluster / map.lasso: a #hex, or @primary … (cluster default = primary; lasso default = the previous red)
const clusterOf = t => mapTok(t, 'cluster', 'var(--brand)');
const lassoOf = t => mapTok(t, 'lasso', 'var(--brand)');
const toks = t => Object.keys(t.tokens || {}).map(k => `  ${k}: ${t.tokens[k]};\n`).join('') + Object.keys(t.vars || {}).map(k => `  ${k}: ${t.vars[k]};\n`).join('');
const extra = t => toks(t) + Object.keys(TOK).filter(k => t.colors[k] && al(t, k)).map(k => `  ${TOK[k]}: ${al(t, k)};\n`).join('') + (t.colors.scheme ? `  color-scheme: ${t.colors.scheme};\n` : '');
const face = t => (t.font.faces || []).map(f => `@font-face { font-family: "${f.family}"; src: url("${f.file}") format("woff2"); font-weight: ${f.weight}; font-style: normal; font-display: swap; }\n`).join('');
const css = (id, t) => `/* generated by tools/brand.js from themes/${id}/theme.json — do not edit by hand */\n:root {\n  --brand: ${al(t, 'primary')}; --brand-ink: ${al(t, 'primaryInk')};\n` +
  `  --map-cluster: ${clusterOf(t)}; --map-lasso: ${lassoOf(t)};\n  --ink: ${al(t, 'ink')}; --muted: ${al(t, 'muted')}; --line: ${al(t, 'line')}; --bg: ${al(t, 'bg')}; --soft: ${al(t, 'soft')};\n${extra(t)}  font-family: ${t.font.family};\n}\n` + face(t) +
  `h1, h2, h3, .brand-name { font-family: ${t.font.heading === 'inherit' ? t.font.family : t.font.heading}; }\n`;
Object.keys(B.tenants).forEach(id => {
  const t = B.tenants[id], dir = path.join(TH, id); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'theme.css'), css(id, t));
  if (t.custom) return;                                   // custom tenant: icon / logo / PNG icons are hand-made files, not generated
  fs.writeFileSync(path.join(dir, 'icon.svg'), icon(t));
  if (!/\.svg$/.test(t.logoMark)) fs.writeFileSync(path.join(dir, 'logo.svg'), logo(t));
});
const t = B.tenants[active], name = t.productName || t.appName;
fs.writeFileSync(path.join(APP, 'manifest.webmanifest'), JSON.stringify({ name: t.manifestName || name, short_name: t.manifestShort || t.shortName, description: name + ' — door-to-door canvassing map',
  start_url: './', scope: './', display: 'standalone', orientation: 'portrait', background_color: t.colors.bg, theme_color: t.colors.theme,
  icons: t.custom ? [{ src: 'themes/' + active + '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: 'themes/' + active + '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'themes/' + active + '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }, { src: 'themes/' + active + '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }]
    : [{ src: 'themes/' + active + '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }] }, null, 2) + '\n');
const ix = path.join(APP, 'index.html'); let html = fs.readFileSync(ix, 'utf8');
html = html.replace(/<title>[^<]*<\/title>/, '<title>' + esc(name) + '</title>')
  .replace(/<meta name="theme-color" content="[^"]*">/, '<meta name="theme-color" content="' + t.colors.theme + '">')
  .replace(/<meta name="apple-mobile-web-app-title" content="[^"]*">/, '<meta name="apple-mobile-web-app-title" content="' + esc(t.shortName) + '">')
  .replace(/href="themes\/[a-z0-9-]+\/theme\.css" id="brand-css"/, 'href="themes/' + active + '/theme.css" id="brand-css"')
  .replace(/<link rel="icon" href="[^"]*"/, '<link rel="icon" href="themes/' + active + '/icon.svg"').replace(/<link rel="apple-touch-icon" href="[^"]*"/, '<link rel="apple-touch-icon" href="themes/' + active + (t.custom ? '/apple-touch-icon.png' : '/icon.svg') + '"');
fs.writeFileSync(ix, html);
const out = { default: B.default, tenants: B.tenants };
fs.writeFileSync(path.join(TH, 'themes.js'), '// generated by tools/brand.js from app/themes/*/theme.json — do not edit by hand (edit a pack, then run `bash tools/ship.sh build`)\nwindow.CA_THEMES = { default: ' + JSON.stringify(out.default) + ', tenants: {\n' + Object.keys(out.tenants).map(id => JSON.stringify(id) + ': ' + JSON.stringify(out.tenants[id])).join(',\n') + '\n} };\n');
console.log('themes: ' + Object.keys(B.tenants).length + ' packs built (' + Object.keys(B.tenants).join(', ') + '); default = ' + active + ' (' + name + ')');
