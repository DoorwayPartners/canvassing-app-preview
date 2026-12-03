// Canvassing App 2.1 — FieldStore (same Apps Script project as FieldApi.gs): the sync's storage layer, built for 200+ reps.
//  · write buffer: a sync's new rows (Events, Knocks, Webhook_Queue, Events_GPS, new Leads) go out as ONE setValues per tab, committed in an order that keeps a
//    crash re-sendable (Leads → Knocks → queue → GPS → Events last, because Events is the idempotency record)
//  · lead index: lead_id → sheet row, cached (CacheService chunks, validated by getLastRow, every use re-checks the row it lands on)
//  · session index: session hash → row, cached; the row itself is still read, so exp / revocation are never served from a cache
//  · duplicate check: reads only the TAIL of the event_id column; an event older than the tail (offline catch-up) falls back to the full column, so it is exact
//    for any phone whose clock is not ahead of the server's
//  · Knocks: a compact log of status/undo events (numeric columns, no JSON) so the Blitz Board and leaderboard never parse Events
//  · pulls are lock-free: they read Leads' updated_at column, then only the rows they return. server_ts is held back by PULL_OVERLAP_MS so a pull that raced a
//    write can never advance a phone's `since` past a row that was not committed yet (re-sent rows are harmless: the phone merges by updated_at)
var FS = { on: false, held: false, buf: {}, memo: {}, lx: null, TAIL: 3000, OVERLAP_MS: 10000, CHUNK: 1500, GAP_CELLS: 6600, BLOCK_MAX: 20000, LMAX_TTL: 30,
  BUFFERED: { Events: 1, Knocks: 1, Webhook_Queue: 1, Events_GPS: 1, Leads: 1 }, MEMOED: { Roster: 1, Meta: 1 } };
function fsBegin_() { FS.on = true; FS.buf = {}; FS.memo = {}; FS.lx = null; FS.batching = false; }
function fsEnd_() { FS.on = false; FS.buf = {}; FS.memo = {}; FS.lx = null; FS.batching = false; }
function fsCache_() { return CacheService.getScriptCache(); }
function fsOverlap_() { var p = faProps_().getProperty('PULL_OVERLAP_MS'); return p === null || p === '' ? FS.OVERLAP_MS : Math.max(0, Number(p) || 0); }   // Script Property PULL_OVERLAP_MS (tests set 0)
function fsTs_(v) { var t = v && typeof v.getTime === 'function' ? v.getTime() : Date.parse(String(v == null ? '' : v)); return t > 0 ? t : 0; }

// ---------- ranges: read / write rows with as few calls as cost-effective ----------
// rows (sheet row numbers) → runs; a gap smaller than GAP_CELLS/width rows is read through (one call costs about as much as reading that many cells)
function fsRuns_(rows, w) {
  var r = rows.slice().sort(function (a, b) { return a - b; }).filter(function (x, i, a) { return !i || x !== a[i - 1]; }), runs = [], gap = Math.max(1, Math.floor(FS.GAP_CELLS / w));
  r.forEach(function (x) { var c = runs[runs.length - 1]; if (c && x - c.end <= gap && x - c.start < FS.BLOCK_MAX) c.end = x; else runs.push({ start: x, end: x }); });
  return runs;
}
function fsReadBlocks_(sh, rows, w) {            // → [{ r0, vals }]
  return fsRuns_(rows, w).map(function (c) { return { r0: c.start, vals: sh.getRange(c.start, 1, c.end - c.start + 1, w).getValues() }; });
}
function fsBlockRow_(blocks, row) { for (var i = 0; i < blocks.length; i++) { var b = blocks[i]; if (row >= b.r0 && row < b.r0 + b.vals.length) return b.vals[row - b.r0]; } return null; }

// ---------- buffered appends ----------
function fsBuffer_(name, vals) { (FS.buf[name] = FS.buf[name] || []).push(vals); }
function fsAppendRows_(sh, name, rows) {
  var w = FA.TABS[name].length, n = sh.getLastRow(), need = n + rows.length;
  if (need > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows() + 1000);
  sh.getRange(n + 1, 1, rows.length, w).setValues(rows); return n + 1;
}
function fsFlush_() {                                                       // commit order = crash-safe order (Events last)
  var started = {};
  ['Leads', 'Knocks', 'Webhook_Queue', 'Events_GPS', 'Events'].forEach(function (name) {
    var rows = FS.buf[name]; if (!rows || !rows.length) return;
    var sh = name === 'Events_GPS' ? feGpsTab_() : name === 'Knocks' ? fsKnocksTab_() : faTab_(name);
    started[name] = fsAppendRows_(sh, name, rows);
  });
  FS.buf = {}; return started;
}

// ---------- lead index ----------
function fsLxSave_(from) {                                                  // rewrite only the chunks that changed (appends touch the last one)
  var lx = FS.lx, put = {}, k = Math.ceil(lx.list.length / FS.CHUNK), i;
  for (i = Math.floor(from / FS.CHUNK); i < k; i++) put['lx:' + i] = JSON.stringify(lx.list.slice(i * FS.CHUNK, (i + 1) * FS.CHUNK));
  put['lx:m'] = JSON.stringify({ n: lx.n, k: k, len: lx.list.length });
  try { fsCache_().putAll(put, 21600); } catch (e) { /* cache full: the next sync rebuilds */ }
}
function fsLxBuild_(sh, last) {
  var list = [], ids = {}; if (last >= 2) sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r, i) { var id = String(r[0]); list.push([id, i + 2]); ids[id] = i + 2; });
  FS.lx = { list: list, ids: ids, n: last }; fsLxSave_(0);
}
function fsLeadIndex_() {
  if (FS.lx) return FS.lx;
  var sh = faTab_('Leads'), last = sh.getLastRow(), cache = fsCache_(), m = cache.get('lx:m'), lx = null;
  if (m) {
    try {
      m = JSON.parse(m); var keys = [], i; for (i = 0; i < m.k; i++) keys.push('lx:' + i);
      var got = keys.length ? cache.getAll(keys) : {}, list = [], ids = {}, okc = true;
      keys.forEach(function (key) { if (!okc) return; if (!got[key]) { okc = false; return; } JSON.parse(got[key]).forEach(function (p) { list.push(p); ids[p[0]] = p[1]; }); });
      if (okc && list.length === m.len && m.n <= last) lx = { list: list, ids: ids, n: m.n };
    } catch (e) { lx = null; }
  }
  if (!lx) { fsLxBuild_(sh, last); return FS.lx; }
  FS.lx = lx;
  if (lx.n < last) {                                                        // rows appended since the index was saved: read only their ids
    var from = lx.list.length; sh.getRange(lx.n + 1, 1, last - lx.n, 1).getValues().forEach(function (r, i) { var id = String(r[0]); lx.list.push([id, lx.n + 1 + i]); lx.ids[id] = lx.n + 1 + i; });
    lx.n = last; fsLxSave_(from);
  }
  return lx;
}
// existing leads by id → { id: { _row, lead_id, campaign, updated_at, json } } plus the blocks they were read from (for the write-back)
function fsLeadRead_(ids) {
  var out = {}, blocks = [], sh = faTab_('Leads'), tried = 0;
  while (true) {
    var lx = fsLeadIndex_(), rows = [], want = {}; ids.forEach(function (id) { if (lx.ids[id]) { rows.push(lx.ids[id]); want[id] = lx.ids[id]; } });
    blocks = fsReadBlocks_(sh, rows, 4); out = {}; var bad = false;
    Object.keys(want).forEach(function (id) { var v = fsBlockRow_(blocks, want[id]); if (!v || String(v[0]) !== id) { bad = true; return; } out[id] = { _row: want[id], lead_id: v[0], campaign: v[1], updated_at: v[2], json: v[3] }; });
    if (!bad || tried++) return { rows: out, blocks: blocks };                // an index that points at the wrong row is rebuilt once, then trusted
    fsCache_().remove('lx:m'); FS.lx = null;
    ids = ids.slice(); fsLxBuild_(sh, sh.getLastRow());
  }
}
function fsLeadWrite_(dirty, read) {                                       // dirty: id → { _row, ...fields }; existing rows go back through the blocks they were read from
  var sh = faTab_('Leads'), h = FA.TABS.Leads, fresh = [], touched = {};
  Object.keys(dirty).forEach(function (id) {
    var x = dirty[id], vals = h.map(function (k) { return x[k] === undefined || x[k] === null ? '' : x[k]; });
    if (x._row) { var b = null; read.blocks.forEach(function (bl) { if (x._row >= bl.r0 && x._row < bl.r0 + bl.vals.length) b = bl; }); b.vals[x._row - b.r0] = vals; touched[b.r0] = b; }
    else { fresh.push(id); fsBuffer_('Leads', vals); }
  });
  Object.keys(touched).forEach(function (r0) { var b = touched[r0]; sh.getRange(b.r0, 1, b.vals.length, h.length).setValues(b.vals); });
  return fresh;
}

// ---------- sessions: hash → row cache; the row is re-read, so exp is always the sheet's ----------
function fsSession_(h, now) {
  var cache = fsCache_(), sh = faTab_('Sessions'), c = cache.get('ses:' + h), row, vals;
  if (c) { row = Number(c); vals = sh.getRange(row, 1, 1, 4).getValues()[0]; if (String(vals[0]) === h) return { _row: row, session_hash: vals[0], rep_id: vals[1], exp: vals[2], created_at: vals[3] }; }
  var n = sh.getLastRow(); if (n < 2) return null;
  var all = sh.getRange(2, 1, n - 1, 4).getValues();
  for (var i = all.length - 1; i >= 0; i--) if (String(all[i][0]) === h) { cache.put('ses:' + h, String(i + 2), 21600); return { _row: i + 2, session_hash: all[i][0], rep_id: all[i][1], exp: all[i][2], created_at: all[i][3] }; }
  return null;
}

// ---------- duplicate check ----------
// ids of the incoming events already stored in `name` (Events / Events_GPS). Tail first; the whole id column only for an event older than the tail.
function fsSeen_(name, sh, events) {
  var seen = {}, n = sh.getLastRow(); if (n < 2 || !events.length) return seen;
  var k = Math.max(FS.TAIL, events.length * 40), from = Math.max(2, n - k + 1), tail = sh.getRange(from, 1, n - from + 1, 1).getValues(), start = 0;
  tail.forEach(function (r) { seen[String(r[0])] = 1; });
  if (from > 2) {
    start = fsTs_(sh.getRange(from, 7, 1, 1).getValues()[0][0]);                // server_ts of the tail's first row (rows append in server_ts order)
    var old = events.some(function (e) { var t = Date.parse(e.device_ts || ''); return !(t >= start); });
    if (old) sh.getRange(2, 1, from - 2, 1).getValues().forEach(function (r) { seen[String(r[0])] = 1; });
  }
  return seen;
}

// ---------- Knocks: compact status/undo log ----------
function fsKnocksTab_() {
  var ss = faDb_(), sh = ss.getSheetByName('Knocks'), h = FA.TABS.Knocks;
  if (sh) return sh;
  var own = !FS.held, lock = null;                                                   // created lazily: a read-only request takes the lock just for this
  if (own) { lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) throw new Error('busy'); }
  try {
    sh = ss.getSheetByName('Knocks'); if (sh) return sh;
    return fsKnocksMake_(ss, h);
  } finally { if (lock) lock.releaseLock(); }
}
function fsKnocksMake_(ss, h) {
  var sh = ss.insertSheet('Knocks'); sh.appendRow(h);
  var ev = ss.getSheetByName('Events'), n = ev ? ev.getLastRow() : 0;          // first use on a database that already holds events: backfill once (we hold the lock)
  if (n >= 2) {
    var rows = [];
    ev.getRange(2, 1, n - 1, 8).getValues().forEach(function (x) {
      if (x[1] !== 'status' && x[1] !== 'undo') return; var e = cdParse_(x[7]); if (!e) return;
      rows.push(fsKnockRow_(fsTs_(x[6]), e, x[3]));
    });
    if (rows.length) fsAppendRows_(sh, 'Knocks', rows);
  }
  return sh;
}
function fsKnockRow_(serverMs, e, rep) {
  var d = Date.parse(e.device_ts || '');
  return [serverMs, String(e.event_id || ''), String(e.type || ''), String(rep), String(e.lead_id || ''), String(e.to || ''), d > 0 ? d : '', String(e.source || ''), String(e.undo_of || '')];
}
// first Knocks row whose server_ms >= ms (rows append in server_ms order); the answer is cached per window start and re-checked before use
function fsKnockStart_(sh, ms, last) {
  var cache = fsCache_(), key = 'kp:' + ms, c = cache.get(key);
  var at = function (r) { return Number(sh.getRange(r, 1, 1, 1).getValues()[0][0]); };
  if (c) { var r = Number(c); if (r >= 2 && r <= last + 1 && (r === 2 || at(r - 1) < ms) && (r > last || at(r) >= ms)) return r; }
  var lo = 2, hi = last + 1; while (lo < hi) { var mid = (lo + hi) >> 1; if (at(mid) >= ms) hi = mid; else lo = mid + 1; }
  cache.put(key, String(lo), 21600); return lo;
}
function fsKnocks_(sinceMs) {                                              // → normalized entries from the first row at/after sinceMs
  var sh = fsKnocksTab_(), last = sh.getLastRow(); if (last < 2) return [];
  var from = fsKnockStart_(sh, sinceMs, last); if (from > last) return [];
  return sh.getRange(from, 1, last - from + 1, 9).getValues().map(function (v) {
    return { server_ms: Number(v[0]), event_id: String(v[1]), type: String(v[2]), rep: String(v[3]), lead_id: String(v[4]), to: String(v[5]), ms: v[6] === '' ? NaN : Number(v[6]), source: String(v[7]), undo_of: String(v[8]) };
  });
}

// ---------- Blitz Board + leaderboard (same results as the 2.0 scans over Events) ----------
// want: undefined = everything (2.0 behaviour); otherwise any of 'board', 'today', 'week'
function fsStats_(list, fromMs) {
  var undone = {}, by = {}, seen = {};
  list.forEach(function (e) { if (e.undo_of) undone[e.undo_of] = 1; });
  list.forEach(function (e) {
    if (e.type === 'undo' || e.undo_of || undone[e.event_id] || e.source === 'bulk' || !cdKnock_(e.to)) return;
    var ms = e.ms; if (!(ms >= fromMs)) return;
    var day = new Date(ms).toISOString().slice(0, 10), k = e.rep + '|' + e.lead_id + '|' + day;
    var o = by[e.rep] = by[e.rep] || { rep: e.rep, doors: 0, contacts: 0, sales: 0 };
    if (!seen[k]) { seen[k] = 1; o.doors++; }
    if (FA.CONTACT[e.to] && !seen[k + '|c']) { seen[k + '|c'] = 1; o.contacts++; }
    if (e.to === 'SOLD' && !seen[k + '|s']) { seen[k + '|s'] = 1; o.sales++; }
  });
  return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.sales - a.sales || b.doors - a.doors; });
}
function fsBoardCalc_(list, d, now) {
  var by = {};
  list.forEach(function (e) {
    if (e.type !== 'status' || !(e.server_ms >= d - 36e5) || !(e.ms >= d) || e.source === 'bulk' || !FA.KNOCK[e.to]) return;
    var o = by[e.rep] = by[e.rep] || { rep: e.rep, knocks: 0, contacts: 0, sold: 0, t: [] }; o.knocks++; o.t.push(e.ms); if (FA.CONTACT[e.to]) o.contacts++; if (e.to === 'SOLD') o.sold++;
  });
  return Object.keys(by).map(function (k) { var o = by[k], s = faStreak_(o.t.sort(function (a, b) { return a - b; }), now);
    return { rep: k, knocks: o.knocks, contacts: o.contacts, sold: o.sold, streak: s[0], best: s[1] }; }).sort(function (a, b) { return b.sold - a.sold || b.knocks - a.knocks; });
}
function fsBoards_(b, now, want) {                                         // → { board?, lb? } read from the Knocks tail since the earliest window asked for
  var all = want === undefined, w = {}; (want || []).forEach(function (k) { w[k] = 1; });
  var needB = all || w.board, needT = all || w.today, needW = all || w.week; if (!needB && !needT && !needW) return {};
  var d = Date.parse(b.day_start || ''), wk = Date.parse(b.week_start || '');
  if (!(d > now - 36 * 36e5 && d <= now)) d = now - 24 * 36e5;
  if (!(wk > now - 8 * 864e5 && wk <= now)) wk = now - 7 * 864e5;
  var from = needW ? Math.min(wk, d - 36e5) : d - 36e5, list = fsKnocks_(from), out = {};
  if (needB) out.board = fsBoardCalc_(list, d, now);
  if (needT || needW) out.lb = { today: needT ? fsStats_(list, d) : [], week: needW ? fsStats_(list, wk) : [], at: faIso_(now) };
  return out;
}
