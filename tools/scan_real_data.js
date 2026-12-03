#!/usr/bin/env node
// Canvassing App — FAIL-CLOSED real-data scan for anything that gets published (source list in tools/publish_files.txt + the built preview-site/).
// Fails on: real-looking phone numbers (only 555 fakes pass), emails (only example.* / .invalid / .local fakes pass), street addresses that are not
// obviously fake (DEMO / SAMPLE / EXAMPLE ...), secrets + tokens + deploy / sheet / drive IDs, real names + carriers + internal repo / sheet names,
// data files (csv / jsonl / big json), coordinates outside the fake Aurora demo grid, and (when this box has them) any real pack id or LUID.
// Usage: node tools/scan_real_data.js [--site-only]. Exit 1 = do not publish.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const walk = p => !fs.existsSync(p) ? [] : fs.statSync(p).isDirectory() ? fs.readdirSync(p).flatMap(f => f === 'node_modules' || f === '.git' ? [] : walk(path.join(p, f))) : [p];
const listed = fs.readFileSync(path.join(__dirname, 'publish_files.txt'), 'utf8').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));
const files = (process.argv.includes('--site-only') ? [] : listed.flatMap(p => walk(path.join(ROOT, p)))).concat(walk(path.join(ROOT, 'preview-site'))).filter((f, i, a) => a.indexOf(f) === i);
const rel = f => path.relative(ROOT, f), bad = [];
const flag = (f, why, ex) => bad.push(rel(f) + ': ' + why + (ex ? '  → ' + String(ex).slice(0, 80) : ''));
const FAKE_STREET = /\b(DEMO|SAMPLE|EXAMPLE|PLACEHOLDER|TEST|MOCK|NEWPORT DEMO|NOWHERE DEMO|FAKE)\b/i;
const NAMES = /cristian|\bcoy\b|doorwaypartners\.com|doorway[_-]field|salesrabbit_|fidium|at&t|\batt[- ]|hub_pack|pack hub|brookline|sanford|1password|lastpass/i;
const SECRETS = /AKfycb|AIza[0-9A-Za-z_-]{20}|ya29\.|gh[opsu]_[A-Za-z0-9]{20,}|github_pat_|BEGIN [A-Z ]*PRIVATE KEY|client_secret|xox[bap]-|sk_live|Bearer\s+[A-Za-z0-9._-]{20,}|script\.google\.com\/macros\/s\/|docs\.google\.com\/(spreadsheets|document)\/d\/|drive\.google\.com\/(file|drive)|\b1[A-Za-z0-9_-]{43}\b/;
const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}/g, EMAIL_OK = /(@example\.(com|org|net)|\.invalid|\.local|@users\.noreply\.github\.com)$/i;
const PHONE = /(?<![\d.])(?:\+?1[ .-]?)?\(?(\d{3})\)?[ .-](\d{3})[ .-](\d{4})(?!\d)/g;
const ADDR = /\b\d{1,5}\s+(?:[NSEW]\.?\s+)?[A-Z][A-Za-z]+(?:\s+[A-Za-z]+){0,2}\s+(?:ST|STREET|AVE|AVENUE|RD|ROAD|DR|DRIVE|LN|LANE|CT|COURT|WAY|BLVD|PL|PLACE|CIR|TRL|TERRACE|HWY)\b/gi;
const real = [];                                                                                  // real pack ids / LUIDs, only when the source data is on this box
try { const h = JSON.parse(fs.readFileSync('/workspace/att-clickable-v4/v8/data/hub_pack_data.json', 'utf8')); const take = o => { if (o && typeof o === 'object') Object.keys(o).forEach(k => { if (/pack_?id/i.test(k) && typeof o[k] === 'string' && o[k].length > 5) real.push(o[k]); take(o[k]); }); }; take(h); } catch (e) { /* not on this box (CI) */ }
for (const f of ['/workspace/att-clickable-v4/v8/overlay/out/overlay_doors.jsonl', '/workspace/att-clickable-v4/v8-preview/overlay/out/overlay_doors.jsonl']) { try { fs.readFileSync(f, 'utf8').split('\n').forEach(l => { const m = /"luid":\s*"([A-Z0-9]{8,})"/.exec(l); if (m) real.push(m[1]); }); } catch (e) { /* skip */ } }
const realSet = new Set(real.filter(x => x && x.length > 5));
// Real-lead ADDRESS + COORDINATE denylist (only when the lead CSVs are on this box): the public demo address points (app/demo/doors.js) must never equal a real lead address or sit within 40 m of a real lead point.
const realAddr = new Set(), realXY = [];
try { const dir = '/workspace/att-zip-tracker/out-hub/csvs'; fs.readdirSync(dir).forEach(z => { const zd = path.join(dir, z); if (!fs.statSync(zd).isDirectory()) return; fs.readdirSync(zd).filter(n => /\.csv$/.test(n)).forEach(n => {
  const lines = fs.readFileSync(path.join(zd, n), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/); const head = lines.shift().split(','); const ia = head.indexOf('Address'), ilat = head.indexOf('Latitude'), ilng = head.indexOf('Longitude');
  lines.forEach(l => { const c = l.split(','); if (ia >= 0 && c[ia]) realAddr.add(c[ia].toUpperCase().replace(/[^A-Z0-9 ]/g, '')); if (ilat >= 0 && +c[ilat]) realXY.push([+c[ilat], +c[ilng]]); }); }); }); } catch (e) { /* lead data not on this machine */ }
const isDoors = f => /(app|preview-site)\/demo\/doors\.js$/.test(f.split(path.sep).join('/'));
function checkDoors(f, s) {
  let D; try { D = new Function('window', s + '; return window.CA_DEMO_DOORS;')({}); } catch (e) { return flag(f, 'demo doors file does not parse'); }
  if (!D || !Array.isArray(D.rows) || D.rows.length > 100) return flag(f, 'demo doors: unexpected shape / more than 100 rows');
  D.rows.forEach(r => { if (r.length !== 6 || !/^\d{1,5}$/.test(r[2]) || !/^[A-Z0-9 ]+$/.test(r[3]) || !(Math.abs(r[0] - 39.61) < 0.2 && Math.abs(r[1] + 104.77) < 0.2)) flag(f, 'demo doors: malformed row / outside the demo area', r.slice(0, 5).join('|'));
    if (realAddr.has((r[2] + ' ' + r[3]).replace(/[^A-Z0-9 ]/g, ''))) flag(f, 'demo door address equals a REAL lead address', r[2] + '…');
    if (realXY.some(q => Math.abs(q[0] - r[0]) < 0.0005 && Math.abs(q[1] - r[1]) < 0.0007 && Math.hypot((q[0] - r[0]) * 110540, (q[1] - r[1]) * 85000) < 40)) flag(f, 'demo door within 40 m of a REAL lead point', r[2] + '…'); });
  if (/first_?name|last_?name|phone|email/i.test(JSON.stringify(D))) flag(f, 'demo doors: resident fields present');
}
files.forEach(f => {
  const ext = path.extname(f), size = fs.statSync(f).size;
  if (/\.(csv|jsonl|tsv|xlsx?|sqlite|db|pem|key|p12|env)$/i.test(f) || path.basename(f).startsWith('.env')) return flag(f, 'data / secret file type');
  if (ext === '.json' && !/(manifest|version|package(-lock)?|appsscript)\.json$/.test(f) && !/(^|\/)(themes\/index|themes\/[^/]+\/theme|config\/copy\/[^/]+\/[A-Za-z0-9_-]+)\.json$/.test(rel(f).split(path.sep).join('/'))) flag(f, 'unexpected .json data file');
  if (size > 700000 && !/package-lock/.test(f)) flag(f, 'unexpectedly large file (' + size + ' bytes)');
  if (!/\.(js|gs|html|css|svg|webmanifest|json|sh|md|yml|txt|png|woff2)$|^\.(gitignore|nojekyll)$/.test(path.basename(f))) return flag(f, 'unknown file type');
  if (ext === '.png' || ext === '.woff2') return;   // binary brand assets (icons, self-hosted font): no text to scan
  const s = fs.readFileSync(f, 'utf8'), self = /(scan_real_data|scan_app)\.js$/.test(f), lock = /package-lock\.json$/.test(f);
  if (isDoors(f)) checkDoors(f, s);
  if (!self && !lock) {
    let m = NAMES.exec(s); if (m) flag(f, 'real name / carrier / internal name', m[0]);
    if ((m = SECRETS.exec(s))) flag(f, 'secret / token / deploy or sheet id', m[0]);
    (s.match(EMAIL) || []).filter(e => !EMAIL_OK.test(e) && !/^[^@]*@(\d|\w+\.\d)/.test(e)).filter(e => !/@(2x|3x)\./.test(e)).forEach(e => flag(f, 'email address', e));
    for (const p of s.matchAll(PHONE)) { if (p[2] !== '555') flag(f, 'real-looking phone number', p[0]); }
    if (!isDoors(f)) for (const a of s.matchAll(ADDR)) { if (!FAKE_STREET.test(a[0]) && !/\b(MAIN|ELM|OAK)\b/i.test('') ) flag(f, 'street address that is not obviously fake', a[0]); }
    if (!isDoors(f)) for (const c of s.matchAll(/(-?\d{2}\.\d{4,})\s*,\s*(-?1\d{2}\.\d{4,})/g)) { if (!(Math.abs(+c[1] - 39.67) < 0.05 && Math.abs(+c[2] + 104.76) < 0.05)) flag(f, 'coordinates outside the fake Aurora demo grid', c[0]); }
  }
  realSet.forEach(id => { if (s.includes(id)) flag(f, 'REAL pack id / LUID from the local data', id.slice(0, 4) + '…'); });
});
console.log('Real-data scan: ' + files.length + ' files · real-id denylist ' + realSet.size + ' ids' + (realAddr.size ? ' · real-address denylist ' + realAddr.size + ' addresses, ' + realXY.length + ' points' : '') + (realSet.size ? '' : ' (source data not on this machine: pattern checks only)'));
bad.slice(0, 60).forEach(b => console.log('  ✗ ' + b));
console.log(bad.length ? '\nFAIL: ' + bad.length + ' finding(s). NOTHING IS PUBLISHED.' : '\nPASS: no real data, names, contacts, addresses, secrets or IDs found.');
process.exit(bad.length ? 1 : 0);
