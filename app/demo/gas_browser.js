// Canvassing App 3.0 — PREVIEW ONLY: a tiny Apps Script runtime in the browser, so the preview runs the REAL server code (server/*.gs, bundled into
// demo/server.bundle.js) against fake data with no Google account, sheet or deploy. Sheets live in this phone's localStorage (key ca_demo_db).
// Loaded by index.html but does nothing unless config DEMO = 'on'. Mirrors tests/gas_mock.js (the Node suite's runtime).
(function () {
  'use strict';
  // ---- synchronous SHA-256 + HMAC (Apps Script's Utilities.computeDigest is synchronous) ----
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256(bytes) {
    const l = bytes.length, n = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(n); m.set(bytes); m[l] = 0x80;
    const dv = new DataView(m.buffer); dv.setUint32(n - 4, (l * 8) >>> 0); dv.setUint32(n - 8, Math.floor(l / 0x20000000));
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), W = new Uint32Array(64);
    const r = (x, k) => (x >>> k) | (x << (32 - k));
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) W[i] = (W[i - 16] + (r(W[i - 15], 7) ^ r(W[i - 15], 18) ^ (W[i - 15] >>> 3)) + W[i - 7] + (r(W[i - 2], 17) ^ r(W[i - 2], 19) ^ (W[i - 2] >>> 10))) >>> 0;
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32); H.forEach((v, i) => new DataView(out.buffer).setUint32(i * 4, v)); return out;
  }
  const enc = s => new TextEncoder().encode(String(s));
  const signed = u8 => Array.from(u8).map(b => (b > 127 ? b - 256 : b));
  function hmac(key, msg) {
    let k = enc(key); if (k.length > 64) k = sha256(k);
    const kp = new Uint8Array(64); kp.set(k); const ip = kp.map(b => b ^ 0x36), op = kp.map(b => b ^ 0x5c), m = enc(msg);
    const inner = new Uint8Array(64 + m.length); inner.set(ip); inner.set(m, 64); const ih = sha256(inner);
    const outer = new Uint8Array(96); outer.set(op); outer.set(ih, 64); return sha256(outer);
  }

  // ---- sheets (persisted to localStorage) ----
  const LS = 'ca_demo_db';
  function makeGas(props) {
    const saved = JSON.parse(localStorage.getItem(LS) || 'null') || { books: {}, props: Object.assign({}, props), cache: {} };
    const data = saved.books, store = saved.props, cache = saved.cache || {};
    let dirty = false;
    const save = () => { if (!dirty) return; dirty = false; try { localStorage.setItem(LS, JSON.stringify({ books: data, props: store, cache: {} })); } catch (e) { console.warn('[demo] storage full', e); } };
    const sheet = (bid, name) => {
      const rows = data[bid][name];
      return { _rows: rows, getName: () => name, getLastRow: () => rows.length, appendRow: v => { rows.push(v.slice()); dirty = true; },
        getMaxRows: () => Math.max(1000, rows.length), insertRowsAfter: () => {},
        deleteRows: (r, n) => { rows.splice(r - 1, n); dirty = true; },
        getRange: (r, c, nr, nc) => ({
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = (rows[r - 1 + i] || [])[c - 1 + j]; return v == null ? '' : v; })),
          setNumberFormat() { return this; },
          setValues: vals => { vals.forEach((v, i) => { const row = rows[r - 1 + i] || (rows[r - 1 + i] = []); v.forEach((x, j) => { row[c - 1 + j] = x instanceof Date ? x.toISOString() : x; }); }); dirty = true; }
        }) };
    };
    const book = id => ({ getId: () => id, getSheetByName: s => (data[id][s] ? sheet(id, s) : null), insertSheet: s => { data[id][s] = []; dirty = true; return sheet(id, s); } });
    const G = {
      Logger: { log: () => {} }, console,
      SpreadsheetApp: { openById: id => { if (!data[id]) throw new Error('no sheet ' + id); return book(id); }, create: () => { const id = 'demo-sheet-' + Date.now().toString(36); data[id] = {}; dirty = true; return book(id); } },
      DriveApp: { getFileById: () => ({ moveTo: f => f }), getFolderById: id => ({ id }) },
      PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in store ? store[k] : null), setProperty: (k, v) => { store[k] = String(v); dirty = true; }, deleteProperty: k => { delete store[k]; dirty = true; } }) },
      CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; },
        getAll: ks => { const o = {}; ks.forEach(k => { if (k in cache) o[k] = cache[k]; }); return o; }, putAll: o => { Object.assign(cache, o); } }) },
      ScriptApp: { getProjectTriggers: () => [], deleteTrigger: () => {}, newTrigger: () => { const b = { timeBased: () => b, everyMinutes: () => b, onMonthDay: () => b, atHour: () => b, create: () => ({}) }; return b; } },
      LockService: { getScriptLock: () => ({ waitLock: () => {}, tryLock: () => true, releaseLock: () => {} }) },
      ContentService: { MimeType: { JSON: 'json' }, createTextOutput: s => ({ _s: s, setMimeType() { return this; }, getContent() { return this._s; } }) },
      UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200 }) },              // preview never calls out: webhooks are "sent" to nowhere
      Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, getUuid: () => crypto.randomUUID(),
        computeDigest: (alg, s) => signed(sha256(enc(s))), computeHmacSha256Signature: (body, secret) => signed(hmac(secret, body)) }
    };
    return { G, save, fresh: !localStorage.getItem(LS), reset: () => localStorage.removeItem(LS) };
  }
  window.CA_GAS = { makeGas, sha256hex: s => Array.from(sha256(enc(s))).map(b => ('0' + b.toString(16)).slice(-2)).join(''), hmacHex: (k, m) => Array.from(hmac(k, m)).map(b => ('0' + b.toString(16)).slice(-2)).join('') };
})();
