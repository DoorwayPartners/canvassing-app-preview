#!/usr/bin/env node
// Fail if a file index.html references, or a ship.sh test/tool requires, is missing from tools/publish_files.txt.
// Stops CI from running tests that were never copied into the preview repo (MODULE_NOT_FOUND).
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const listed = fs.readFileSync(path.join(ROOT, 'tools/publish_files.txt'), 'utf8')
  .split('\n').map(l => l.replace(/#.*$/, '').trim()).filter(Boolean);

function allowed(rel) {
  const n = rel.replace(/\\/g, '/').replace(/^\.\//, '');
  return listed.some(p => {
    const q = p.replace(/\\/g, '/').replace(/\/$/, '');
    return n === q || n.startsWith(q + '/');
  });
}

const missing = [], seen = new Set();
function need(rel, why) {
  const n = path.relative(ROOT, path.resolve(ROOT, rel)).replace(/\\/g, '/');
  if (n.startsWith('..')) return;
  if (seen.has(n + '|' + why)) return;
  seen.add(n + '|' + why);
  if (!allowed(n)) missing.push(n + '  (' + why + ')');
}

need('app/index.html', 'index.html');
const html = fs.readFileSync(path.join(ROOT, 'app/index.html'), 'utf8');
for (const m of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
  const u = m[1].split('?')[0].split('#')[0];
  if (!u || u === '#' || /^(https?:|\/\/|data:|mailto:|javascript:)/i.test(u)) continue;
  need(path.join('app', u), 'index.html');
}

const ship = fs.readFileSync(path.join(ROOT, 'tools/ship.sh'), 'utf8');
const entries = [];
for (const m of ship.matchAll(/\bnode\s+((?:tests|tools)\/[^\s;|&]+\.js)/g)) entries.push(m[1]);

function walk(file, from) {
  const rel = path.relative(ROOT, file).replace(/\\/g, '/');
  need(rel, from);
  if (!fs.existsSync(file) || !/\.js$/.test(file)) return;
  const src = fs.readFileSync(file, 'utf8');
  for (const m of src.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1];
    if (!spec.startsWith('.')) continue;
    let resolved;
    try { resolved = require.resolve(path.resolve(path.dirname(file), spec)); }
    catch (e) { missing.push(path.relative(ROOT, path.resolve(path.dirname(file), spec)).replace(/\\/g, '/') + '  (require from ' + rel + ' — not found)'); continue; }
    if (!resolved.startsWith(ROOT + path.sep) && resolved !== path.join(ROOT, rel)) continue;
    if (resolved.includes(path.sep + 'node_modules' + path.sep)) continue;
    walk(resolved, rel);
  }
}
entries.forEach(t => walk(path.join(ROOT, t), 'ship.sh'));

if (missing.length) {
  const uniq = [...new Set(missing)];
  console.error('publish allowlist is missing files the preview repo needs:\n  ' + uniq.join('\n  '));
  console.error('Add them to tools/publish_files.txt');
  process.exit(1);
}
const files = new Set([...seen].map(s => s.split('|')[0]));
console.log('publish allowlist: ' + files.size + ' referenced files are listed (' + entries.length + ' ship.sh node entrypoints, index.html)');
