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
files.forEach(f => {
  const ext = path.extname(f), size = fs.statSync(f).size;
  if (/\.(csv|jsonl|tsv|xlsx?|sqlite|db|pem|key|p12|env)$/i.test(f) || path.basename(f).startsWith('.env')) return flag(f, 'data / secret file type');
  if (ext === '.json' && !/(manifest|version|package(-lock)?|appsscript)\.json$/.test(f)) flag(f, 'unexpected .json data file');
  if (size > 700000 && !/package-lock/.test(f)) flag(f, 'unexpectedly large file (' + size + ' bytes)');
  if (!/\.(js|gs|html|css|svg|webmanifest|json|sh|md|yml|txt|png)$|^\.(gitignore|nojekyll)$/.test(path.basename(f))) return flag(f, 'unknown file type');
  if (ext === '.png') return;
  const s = fs.readFileSync(f, 'utf8'), self = /(scan_real_data|scan_app)\.js$/.test(f), lock = /package-lock\.json$/.test(f);
  if (!self && !lock) {
    let m = NAMES.exec(s); if (m) flag(f, 'real name / carrier / internal name', m[0]);
    if ((m = SECRETS.exec(s))) flag(f, 'secret / token / deploy or sheet id', m[0]);
    (s.match(EMAIL) || []).filter(e => !EMAIL_OK.test(e) && !/^[^@]*@(\d|\w+\.\d)/.test(e)).filter(e => !/@(2x|3x)\./.test(e)).forEach(e => flag(f, 'email address', e));
    for (const p of s.matchAll(PHONE)) { if (p[2] !== '555') flag(f, 'real-looking phone number', p[0]); }
    for (const a of s.matchAll(ADDR)) { if (!FAKE_STREET.test(a[0]) && !/\b(MAIN|ELM|OAK)\b/i.test('') ) flag(f, 'street address that is not obviously fake', a[0]); }
    for (const c of s.matchAll(/(-?\d{2}\.\d{4,})\s*,\s*(-?1\d{2}\.\d{4,})/g)) { if (!(Math.abs(+c[1] - 39.67) < 0.05 && Math.abs(+c[2] + 104.76) < 0.05)) flag(f, 'coordinates outside the fake Aurora demo grid', c[0]); }
  }
  realSet.forEach(id => { if (s.includes(id)) flag(f, 'REAL pack id / LUID from the local data', id.slice(0, 4) + '…'); });
});
console.log('Real-data scan: ' + files.length + ' files · real-id denylist ' + realSet.size + ' ids' + (realSet.size ? '' : ' (source data not on this machine: pattern checks only)'));
bad.slice(0, 60).forEach(b => console.log('  ✗ ' + b));
console.log(bad.length ? '\nFAIL: ' + bad.length + ' finding(s). NOTHING IS PUBLISHED.' : '\nPASS: no real data, names, contacts, addresses, secrets or IDs found.');
process.exit(bad.length ? 1 : 0);
