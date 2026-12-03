// Canvassing App 2.1 — ImportGates (pure, no DOM, no network; browser: window.CA_GATES, Node: tests). The safety rules for a big CSV import:
//   TEST_10   the first import of a file is ONLY its first 10 valid rows. Look at them on the map, then confirm.
//   BATCH     after the test is confirmed, the rest goes in batches of at most 1,500 rows (each batch is its own undoable import).
//   NEEDS_GEOCODE  a row with an address but no usable GPS is never imported as a pin. It is held, listed, and exported as a CSV to geocode; the fixed file goes back
//             through the same gates. (Rows with neither an address nor GPS are plain invalid.)
// State per file (kept by the app in the phone's meta): { test_done, confirmed, lines: [line numbers already imported], batches }.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.CA_GATES = factory(); })(this, function () {
  'use strict';
  const G = { TEST_N: 10, BATCH_MAX: 1500, NEEDS_GEOCODE: 'NEEDS_GEOCODE' };
  const GEO_ERR = /latitude\/longitude|coordinates|address not found|street|not looked up|geocod/i;
  const fileKey = (filename, total) => String(filename || 'file') + '#' + total;
  const fresh = () => ({ test_done: false, confirmed: false, lines: [], batches: 0 });
  // an invalid row whose ONLY problems are about the pin position, and which has a street address to look up
  function needsGeocode(row) {
    if (!row || row.ok || !row.errors || !row.errors.length) return false;
    const a = row.raw && row.raw.address; if (!a || /^Pin\s/i.test(a) || !/^\d+[A-Za-z]?\s+\S/.test(String(a).trim())) return false;
    return row.errors.every(e => GEO_ERR.test(e) && !/missing Address/i.test(e));
  }
  // rows = analyzed rows ({ line, ok, errors, raw }); state = this file's gate state; → what the Import button does now
  function plan(rows, state, opts) {
    state = Object.assign(fresh(), state || {}); opts = opts || {};
    const done = new Set(state.lines), held = rows.filter(needsGeocode), pend = rows.filter(r => r.ok && !done.has(r.line)), tn = opts.testN || G.TEST_N, bm = Math.min(opts.batchMax || G.BATCH_MAX, G.BATCH_MAX);
    const base = { held, pending: pend.length, imported: state.lines.length };
    if (!state.test_done) return Object.assign(base, { stage: 'TEST_10', take: pend.slice(0, tn), note: 'Test import: the first ' + Math.min(tn, pend.length) + ' doors only', batches: Math.ceil(Math.max(0, pend.length - tn) / bm) });
    if (!pend.length) return Object.assign(base, { stage: 'DONE', take: [], note: 'Everything valid in this file is imported', batches: 0 });
    if (!state.confirmed) return Object.assign(base, { stage: 'CONFIRM', take: [], note: 'Check the test doors on the map, then confirm', batches: Math.ceil(pend.length / bm) });
    const n = Math.ceil(pend.length / bm), no = state.batches + 1;
    return Object.assign(base, { stage: 'BATCH', take: pend.slice(0, bm), batchNo: no, batches: n, note: 'Batch ' + no + (no > 1 || n > 1 ? ' (' + n + ' left)' : '') + ': ' + Math.min(bm, pend.length) + ' doors' });
  }
  // after a successful import of `taken` rows at `stage`
  function record(state, stage, taken) {
    const s = Object.assign(fresh(), state || {}); s.lines = s.lines.concat(taken.map(r => r.line));
    if (stage === 'TEST_10') { s.test_done = true; s.confirmed = false; } else if (stage === 'BATCH') s.batches++;
    return s;
  }
  const confirm = state => Object.assign(fresh(), state || {}, { confirmed: true });
  const csvCell = v => { v = v == null ? '' : String(v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  // the rows to geocode, as a CSV the owner can fix (add Latitude / Longitude) and import again: every original column + the reason
  function geocodeCsv(rows, head) {
    const held = rows.filter(needsGeocode), cols = head && head.length ? head : ['Address', 'Apt/Suite', 'City', 'State/Region', 'Postal Code', 'Latitude', 'Longitude'];
    const lines = [['Line', 'Geo_status', 'Reason'].concat(cols)].concat(held.map(r => [r.line, G.NEEDS_GEOCODE, r.errors.join('; ')].concat(r.cells || cols.map(c => ''))));
    return '\uFEFF' + lines.map(l => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }
  return { G, fileKey, fresh, needsGeocode, plan, record, confirm, geocodeCsv };
});
