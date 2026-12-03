// Canvassing App 3.0 (from Doorway Field 2.0) — LeadImport (Owner/Manager): CSV → doors. SalesRabbit 19-column files match on their own; other
// files match by header aliases, and the Columns table lets you change any match. Pack_ID and LUID are kept (LUID is also read from Notes, "LUID DEMO000001");
// columns with no app field ride along as extras. Doors already on the map: Update or Skip. Every import is pushed to the server ('upsert') and can be undone
// (added doors removed, updated doors put back). Nothing is written until you tap Import.
(function () {
  'use strict';
  const DF = window.DF;
  const $ = s => DF.$(s);
  // The 19 SalesRabbit headers, exact text and order (sample CSV + 1:1 mapping)
  const SR_HEADERS = ['Assigned to (email)', 'Assigned to (name)', 'Status', 'Business Name', 'First Name', 'Last Name', 'Phone', 'Email', 'Address',
    'Apt/Suite', 'City', 'State/Region', 'Postal Code', 'Country', 'Latitude', 'Longitude', 'Notes', 'Appointment', 'Date Created'];
  const SR_FIELD = ['assigned_rep_email', '_rep_name', 'status_code', '_business', 'first_name', 'last_name', 'phone', 'email', 'address',
    'apt', 'city', 'state', 'zip', '_country', 'lat', 'lng', 'rep_note', 'appt_at', '_created'];
  // Header key = lower-case, letters/digits only ("Apt/Suite" -> "aptsuite"). Schema + Tool #1 aliases after the SalesRabbit names.
  const key = h => String(h).toLowerCase().replace(/[^a-z0-9]/g, '');
  const ALIASES = {
    org_id: ['orgid', 'org'], turf_id: ['turfid', 'turf', 'turfunitid', 'turfname'], lat: ['gpslat', 'lat', 'y'], lng: ['lng', 'lon', 'long', 'x', 'gpslng', 'gpslon'],
    address: ['street', 'streetaddress', 'address1', 'addr', 'fulladdress'], apt: ['apt', 'unit', 'apartment', 'suite', 'address2', 'aptunit'],
    city: ['town'], state: ['state', 'st'], zip: ['zip', 'zipcode', 'postal', 'zip5'], first_name: ['firstname', 'first', 'givenname'],
    last_name: ['lastname', 'last', 'surname', 'familyname'], phone: ['phonenumber', 'mobile', 'cell', 'telephone'], email: ['emailaddress'],
    status_code: ['statuscode', 'leadtype', 'disposition'], turf_intel_note: ['turfintelnote', 'intel', 'turfnote', 'scorecardreason'],
    rep_note: ['repnote', 'note'], appt_at: ['apptat'], campaign: ['campaign', 'carrier'], created_at: ['createdat'], assigned_rep_email: ['assignedrepemail', 'rep', 'repemail', 'assignedrep', 'assignedto'], updated_at: ['updatedat'], pack_id: ['packid', 'pack', 'packname', 'packcode'], luid: ['luid', 'locationid', 'locid', 'locationuid']
  };
  const SAMPLE = [     // fake people + fake addresses (preview / training only)
    ['', 'Agent 1', 'New', '', 'Avery', 'Sample', '303-555-0101', '', '100 DEMO ST', '', 'AURORA', 'CO', '80013', 'US', '39.66810', '-104.76120', 'LUID DEMO000001', '', '2026-12-01 09:00', 'DEMO-PACK-A'],
    ['', 'Agent 1', 'NH1', '', 'Blake', 'Sample', '303-555-0102', '', '104 DEMO ST', 'APT 2', 'AURORA', 'CO', '80013', 'US', '39.66830', '-104.76090', 'LUID DEMO000002', '', '2026-12-01 09:00', 'DEMO-PACK-A'],
    ['', '', 'New', '', 'Casey', 'Sample', '303-555-0103', '', '200 EXAMPLE AVE', '', 'AURORA', 'CO', '80013', 'US', '39.66900', '-104.75980', 'Gate code on file', '', '2026-12-01 09:00', 'DEMO-PACK-B'],
    ['', '', 'GB', 'Sample Diner', 'Dana', 'Sample', '303-555-0104', '', '204 EXAMPLE AVE', '', 'AURORA', 'CO', '80013', 'US', '39.66920', '-104.75950', 'Owner back Tuesday · LUID DEMO000004', '', '2026-12-01 09:00', 'DEMO-PACK-B'],
    ['', '', 'Not Interested', '', 'Emerson', 'Sample', '', '', '9 PLACEHOLDER CT', '', 'AURORA', 'CO', '80013', 'US', '39.67010', '-104.75800', '', '', '2026-12-01 09:00', 'DEMO-PACK-B']
  ];
  let pending = null, filter = 'all';
  const GT = window.CA_GATES;                                              // 2.1 import gates (import/ImportGates.js): TEST_10 → confirm → batches ≤ 1,500; NEEDS_GEOCODE rows held
  const gatesOn = () => !!GT && DF.cfg.IMPORT_GATES !== 'off';
  const gkey = () => GT.fileKey(pending.filename, pending.rows.length), gates = () => DF.sync.meta('import_gates') || {};
  const gstate = () => Object.assign(GT.fresh(), gates()[gkey()] || {}), gsave = st => { const all = Object.assign({}, gates()); all[gkey()] = st; return DF.sync.setMeta('import_gates', all); };

  // ---- CSV (RFC 4180: quotes, CRLF, BOM) ----
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    text = String(text).replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(v => String(v).trim() !== ''));
  }
  const csvCell = v => /[",\r\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
  const sampleCsv = () => [SR_HEADERS.concat(['Pack_ID'])].concat(SAMPLE).map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  const TARGETS = ['address', 'apt', 'city', 'state', 'zip', 'lat', 'lng', 'pack_id', 'luid', 'first_name', 'last_name', 'phone', 'email', 'status_code', 'assigned_rep_email', '_rep_name', 'rep_note', 'appt_at', '_created', '_business', '_country', 'turf_intel_note'];
  const LABEL = { _rep_name: 'Rep name', _created: 'Date created', _business: 'Business name', _country: 'Country', assigned_rep_email: 'Rep (email / id)', status_code: 'Status', rep_note: 'Notes', appt_at: 'Appointment', turf_intel_note: 'Intel note', pack_id: 'Pack_ID', luid: 'LUID', lat: 'Latitude', lng: 'Longitude', zip: 'Zip' };
  const label = f => LABEL[f] || f.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
  function mapHeaders(header, over) {
    const keys = header.map(key), map = {};
    if (over) { Object.keys(over).forEach(i => { if (TARGETS.includes(over[i])) map[over[i]] = +i; }); const used = new Set(Object.values(map)); return { map, unmapped: header.filter((h, i) => !used.has(i)), salesrabbit: false }; }
    SR_HEADERS.forEach((h, i) => { const at = keys.indexOf(key(h)); if (at >= 0) map[SR_FIELD[i]] = at; });   // SalesRabbit 1:1 first
    Object.keys(ALIASES).forEach(f => { if (map[f] !== undefined) return; const at = keys.findIndex(k => ALIASES[f].includes(k)); if (at >= 0) map[f] = at; });
    const used = new Set(Object.values(map));
    return { map, unmapped: header.filter((h, i) => !used.has(i)), salesrabbit: SR_HEADERS.every(h => keys.includes(key(h))) };
  }
  // Dates: ISO "2026-11-20 18:30[:00]" or US "11/20/2026 6:30 PM" (parsed by hand: iPhone Safari rejects "YYYY-MM-DD HH:MM")
  function parseDate(v) {
    v = String(v || '').trim(); if (!v) return '';
    let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/), y, mo, d, h = 0, mi = 0;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; h = +(m[4] || 0); mi = +(m[5] || 0); }
    else if ((m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?)?$/))) {
      mo = +m[1]; d = +m[2]; y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; h = +(m[4] || 0); mi = +(m[5] || 0);
      if (m[6]) { const pm = /p/i.test(m[6]); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    } else return null;
    const dt = new Date(y, mo - 1, d, h, mi);
    return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d && h < 24 && mi < 60 ? dt.toISOString() : null;
  }
  function statusFrom(v) {          // code, short label or label ("Not Interested") -> code; Tool #1 lead_type handled by OfflineSync
    const t = String(v || '').trim(); if (!t) return 'NEW';
    const hit = DF.sync.STATUS.find(s => [s.code, s.short, s.label].some(x => x.toLowerCase() === t.toLowerCase()));
    return hit ? hit.code : (window.CA_CSV && window.CA_CSV.statusAlias(t)) || DF.sync.statusCode(t);   // Doorway file statuses (Prospects, Wireless Likely / Maybe) -> New
  }
  const turfStamp = name => 'IMP-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + String(name || 'CSV').replace(/\.[^.]+$/, '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);

  // ---- build + validate every row (nothing is written until Submit) ----
  function analyze(text, filename, over) {
    const grid = parseCsv(text), head = grid[0] || [], hm = mapHeaders(head, over), turf = turfStamp(filename), seen = {};
    const used = new Set(Object.values(hm.map)), extraCols = head.map((h, i) => i).filter(i => !used.has(i) && (!over || over[i] !== '_ignore') && String(head[i]).trim()).slice(0, 12);
    const rows = grid.slice(1).map((cells, i) => {
      const raw = {}; Object.keys(hm.map).forEach(f => { raw[f] = String(cells[hm.map[f]] || '').trim(); });
      const ex = {}; extraCols.forEach(c => { const v = String(cells[c] || '').trim(); if (v) ex[String(head[c]).trim().slice(0, 40)] = v.slice(0, 200); });
      if (Object.keys(ex).length) raw._extra = ex;
      const row = check(raw, i + 2, turf, seen); row.cells = cells.map(v => String(v == null ? '' : v)); return row;
    });
    return { filename, text, head, over: over || null, sample: grid[1] || [], rows, map: hm.map, extraCols, unmapped: hm.unmapped, salesrabbit: hm.salesrabbit, missing: ['address', 'lat', 'lng'].filter(f => hm.map[f] === undefined) };
  }
  function check(raw, line, turf, seen) {
    const hasXY = raw.lat !== undefined && raw.lng !== undefined && raw.lat !== '' && raw.lng !== '';
    if (!raw.address && hasXY) raw = Object.assign({}, raw, { address: 'Pin ' + raw.lat + ', ' + raw.lng });   // coordinates-only row: label the pin
    const errs = [], lt = /^(dnc|excluded_dnc)$/i.test(raw.status_code || '');
    const notes = [raw.rep_note, raw._business ? 'Business: ' + raw._business : ''].filter(Boolean).join(' · ');
    const appt = parseDate(raw.appt_at), created = parseDate(raw._created);
    if (!raw.luid) { const m = String(raw.rep_note || '').match(/\bLUID[:#\s]*([A-Z0-9]{6,})/i); if (m) raw = Object.assign({}, raw, { luid: m[1].toUpperCase() }); }
    if (window.CA_CSV && window.CA_CSV.statusAlias(raw.status_code)) raw = Object.assign({}, raw, { _extra: Object.assign({}, raw._extra, { 'CSV Status': raw.status_code }) });
    const id = DF.sync.leadId(raw.address, raw.apt, String(raw.zip || '').replace(/\D/g, '').slice(0, 5).padStart(raw.zip ? 5 : 0, '0')), cur = DF.sync.get(id);
    const rr = DF.roster.get(raw.assigned_rep_email) || DF.roster.get(raw._rep_name);
    const lead = DF.sync.normalize(Object.assign({}, raw, { org_id: raw.org_id || DF.cfg.ORG_ID, turf_id: raw.turf_id || (cur ? cur.turf_id : turf), status_code: statusFrom(raw.status_code),
      assigned_rep_email: rr ? rr.id : raw.assigned_rep_email || '', rep_note: notes, appt_at: appt || '', created_at: created || '', updated_at: '', extra: raw._extra }));
    const g = DF.geoimport ? DF.geoimport.apply(raw, lead) : null;          // address-first import (import/GeoBridge.js): may place / correct / flag the pin
    if (!raw.address && !hasXY) errs.push('missing Address and Latitude/Longitude');
    else if (!hasXY && g && g.error) errs.push(g.error);
    else if (!hasXY && !g) errs.push('needs Latitude/Longitude to place the pin (no free geocoder)');
    else if (!isFinite(lead.lat) || !isFinite(lead.lng) || Math.abs(lead.lat) > 90 || Math.abs(lead.lng) > 180 || (lead.lat === 0 && lead.lng === 0)) errs.push('invalid coordinates');
    // v1.1.1: Assigned to (email) is never a reason to reject; blank = Unassigned, unknown/external emails are kept as-is
    if (lt) errs.push('DNC is never imported');
    else if (!DF.sync.BY_CODE[lead.status_code]) errs.push('unknown status ' + raw.status_code);
    if (lead.zip && !/^\d{5}$/.test(lead.zip)) errs.push('bad Postal Code');
    if (raw._country && !/^(us|usa|united states( of america)?)$/i.test(raw._country)) errs.push('Country must be US');
    if (appt === null) errs.push('bad Appointment date');
    if (created === null) errs.push('bad Date Created');
    if (!errs.length && seen[lead.lead_id]) errs.push('duplicate of line ' + seen[lead.lead_id]);
    if (!errs.length) seen[lead.lead_id] = line;
    const out = { line, lead, raw, errors: errs, ok: !errs.length, exists: !!DF.sync.get(lead.lead_id), rep_name: raw._rep_name || '', created: created || '', geo: g ? g.info : null };
    out.needs_geocode = !!GT && GT.needsGeocode(out);                        // address but no usable pin position: held as NEEDS_GEOCODE, never imported blind
    return out;
  }

  // ---- preview grid ----
  function renderPreview() {
    const box = $('#import-preview'); if (!pending) { box.hidden = true; return; }
    box.hidden = false;
    const all = pending.rows, ok = all.filter(r => r.ok), bad = all.filter(r => !r.ok);
    const geoRows = all.filter(r => r.needs_geocode), gate = gatesOn() ? GT.plan(all, gstate()) : null;
    const show = filter === 'valid' ? ok : filter === 'invalid' ? bad : filter === 'geo' ? geoRows : all;
    $('#pv-file').textContent = pending.filename + (pending.salesrabbit ? ' · SalesRabbit 19-column format' : ' · mapped: ' + Object.keys(pending.map).filter(f => f[0] !== '_').join(', '));
    $('#pv-tab-all').textContent = 'All (' + all.length + ')'; $('#pv-tab-valid').textContent = 'Valid (' + ok.length + ')'; $('#pv-tab-invalid').textContent = 'Invalid (' + bad.length + ')';
    DF.$$('.pv-tab').forEach(t => t.classList.toggle('active', t.dataset.filter === filter));
    const dup = $('#pv-dup').value, n = (gate ? gate.take : ok).filter(r => !(r.exists && dup === 'skip')).length;
    $('#pv-submit').disabled = !n; $('#pv-submit').textContent = gate ? (gate.stage === 'TEST_10' ? 'Import test: ' + n + ' door' + (n === 1 ? '' : 's') : gate.stage === 'BATCH' ? 'Import batch ' + gate.batchNo + ' of ' + (gate.batchNo - 1 + gate.batches) + ' (' + n + ' doors)' : gate.stage === 'CONFIRM' ? 'Confirm the test first' : 'All imported') : 'Import ' + n + ' door' + (n === 1 ? '' : 's');
    $('#pv-tab-geo').hidden = !geoRows.length; $('#pv-tab-geo').textContent = 'Needs geocode (' + geoRows.length + ')'; $('#pv-geo-csv').hidden = !geoRows.length;
    $('#pv-confirm').hidden = !(gate && gate.stage === 'CONFIRM');
    $('#pv-gate').hidden = !gate && !geoRows.length;
    $('#pv-gate').textContent = [gate ? gate.note + (gate.stage === 'TEST_10' && gate.batches ? ' · then ' + gate.batches + ' batch' + (gate.batches === 1 ? '' : 'es') + ' of up to ' + GT.G.BATCH_MAX : '') : '', geoRows.length ? geoRows.length + ' row' + (geoRows.length === 1 ? '' : 's') + ' NEEDS_GEOCODE (address but no usable GPS): held, not imported' : ''].filter(Boolean).join(' · ');
    renderMap();
    $('#pv-missing').textContent = pending.missing.length ? 'Missing columns: ' + pending.missing.join(', ') : '';
    $('#pv-body').innerHTML = show.slice(0, 500).map(r => '<tr class="' + (r.ok ? 'ok' : 'bad') + '" data-line="' + r.line + '"><td>' + r.line + '</td><td>' + (r.ok ? (r.exists ? (dup === 'skip' ? 'skip' : 'update') : 'new') : '✕') +
      '</td><td class="issues">' + (r.needs_geocode ? '<b>NEEDS_GEOCODE</b> ' : '') + DF.esc(r.errors.join('; ')) + (DF.geoimport ? DF.geoimport.badge(r) : '') + '</td><td>' + DF.esc(r.raw.address || '') + (r.raw.apt ? ' ' + DF.esc(r.raw.apt) : '') + '<small>' + DF.esc([r.raw.city, r.raw.state, r.raw.zip].filter(Boolean).join(' ')) + '</small></td><td>' +
      DF.esc(r.lead.pack_id || '') + (r.lead.luid ? '<small>' + DF.esc(r.lead.luid) + '</small>' : '') + '</td><td>' + DF.esc(r.lead.assigned_rep_email ? DF.roster.name(r.lead.assigned_rep_email) : 'Unassigned' + (r.rep_name ? ' (' + r.rep_name + ')' : '')) +
      '</td></tr>').join('') + (show.length > 500 ? '<tr><td colspan="6">First 500 of ' + show.length + ' rows shown</td></tr>' : '');
    DF.bus.emit('import:rendered', pending);
    return { all: all.length, valid: ok.length, invalid: bad.length, shown: Math.min(show.length, 500), gate: gate && gate.stage, take: gate ? gate.take.length : ok.length, held: geoRows.length };
  }
  // ---- 1 · Columns: what each column in the file goes to; change one → the whole file is re-checked ----
  function renderMap() {
    const at = {}; Object.keys(pending.map).forEach(f => { at[pending.map[f]] = f; });
    $('#pv-map').innerHTML = pending.head.map((h, i) => { const cur = at[i] || (pending.extraCols.includes(i) ? '_extra' : '_ignore');
      return '<tr data-i="' + i + '"><td>' + DF.esc(h) + '</td><td><select class="pv-to" aria-label="Goes to">' + ['_extra', '_ignore'].concat(TARGETS).map(f => '<option value="' + f + '"' + (f === cur ? ' selected' : '') + '>' +
        (f === '_extra' ? 'Keep as extra info' : f === '_ignore' ? 'Ignore' : DF.esc(label(f))) + '</option>').join('') + '</select></td><td>' + DF.esc(String(pending.sample[i] || '').slice(0, 40)) + '</td></tr>'; }).join('');
    DF.$$('#pv-map .pv-to').forEach(sel => sel.addEventListener('change', () => remap(+sel.closest('tr').dataset.i, sel.value)));
  }
  function remap(i, to) {
    if (!pending) return null;
    const over = {}; DF.$$('#pv-map tr').forEach(tr => { over[tr.dataset.i] = DF.$('.pv-to', tr).value; });
    if (TARGETS.includes(to)) Object.keys(over).forEach(k => { if (+k !== i && over[k] === to) over[k] = '_extra'; });   // one column per field
    over[i] = to;
    pending = analyze(pending.text, pending.filename, over); return renderPreview();
  }
  function assignBlanks(email) {     // fill missing "Assigned to (email)" from the picker, then re-validate
    if (!pending || !email) return;
    const seen = {}, turf = turfStamp(pending.filename);
    pending.rows = pending.rows.map(r => check(Object.assign({}, r.raw, r.raw.assigned_rep_email ? {} : { assigned_rep_email: email }), r.line, turf, seen));
    renderPreview();
  }
  async function preview(text, filename) {
    if (!DF.isManager()) { DF.toast('Owner / Manager only'); return null; }
    if (DF.geoimport) DF.geoimport.reset();
    pending = analyze(text, filename); filter = 'all';
    if (DF.geoimport && await DF.geoimport.run(pending)) pending = analyze(text, filename);   // look the addresses up, then re-check every row against them
    $('#pv-assign').innerHTML = '<option value="">Assign Unassigned rows to…</option>' + reps().map(r => '<option value="' + DF.esc(r.key) + '">' + DF.esc(r.name) + '</option>').join('');
    return renderPreview();
  }
  async function confirmTest() { if (!pending || !gatesOn() || !DF.isManager()) return null; await gsave(GT.confirm(gstate())); return renderPreview(); }
  function geocodeCsv() { return pending ? GT.geocodeCsv(pending.rows.map(r => Object.assign({}, r, { cells: r.cells })), pending.head) : ''; }
  function downloadGeocode() { const csv = geocodeCsv(); if (csv) download(csv, 'Canvassing_NEEDS_GEOCODE_' + new Date().toISOString().slice(0, 10) + '.csv'); return csv; }
  async function submit() {
    if (!pending || !DF.isManager()) return null;
    const gate = gatesOn() ? GT.plan(pending.rows, gstate()) : null;
    if (gate && !gate.take.length) return null;                              // CONFIRM / DONE: nothing to import
    const ok = gate ? gate.take : pending.rows.filter(r => r.ok), id = 'imp-' + Date.now().toString(36), dup = $('#pv-dup').value === 'skip' ? 'skip' : 'update';
    const rep = await DF.sync.importRows(ok.map(r => Object.assign({}, r.lead, { updated_at: '', campaign: r.raw.campaign || DF.cfg.DEFAULT_CAMPAIGN })), { source: 'csv', dup, push: true, importId: id });
    const rec = { id, status: rep.rejected.length ? 'Failed rows' : pending.rows.length > ok.length ? 'Completed with errors' : 'Completed', created: new Date().toISOString(),
      file: pending.filename, by: DF.auth.id, gate: gate ? { key: gkey(), stage: gate.stage, batch: gate.batchNo || 0, lines: ok.map(r => r.line) } : undefined, valid: ok.length, submitted: pending.rows.length, processed: rep.added + rep.updated, added: rep.added, updated: rep.updated, skipped: rep.skipped, ids: rep.ids, updatedIds: rep.updatedIds, geo: DF.geoimport ? DF.geoimport.summary(ok) : null };
    await DF.sync.setMeta('imp_before_' + id, rep.before);
    await DF.sync.setMeta('imports', [rec].concat(history()).slice(0, 200));
    DF.sync.flush();
    $('#import-report').textContent = rec.file + ': ' + rep.added + ' added · ' + rep.updated + ' updated · ' + rep.skipped + ' skipped · ' + (rec.submitted - rec.valid) + ' with problems not imported';
    $('#import-report').insertAdjacentHTML('beforeend', ' <button type="button" class="btn" id="imp-undo-now">Undo import</button>');
    $('#imp-undo-now').addEventListener('click', () => undoImport(0));
    if (DF.geoimport) { DF.geoimport.reset(); $('#import-report').insertAdjacentHTML('beforeend', DF.geoimport.reportHtml(rec.geo)); }
    let more = false;
    if (gate) {                                                               // the next gate step stays open in the same preview
      await gsave(GT.record(gstate(), gate.stage, ok)); const text = pending.text, fn = pending.filename, over = pending.over;
      pending = analyze(text, fn, over); const nx = GT.plan(pending.rows, gstate()); more = nx.stage !== 'DONE' || nx.held.length > 0;
      $('#import-report').insertAdjacentHTML('beforeend', ' · ' + (nx.stage === 'CONFIRM' ? 'look at these doors on the map, then confirm to continue' : nx.stage === 'BATCH' ? 'next: ' + nx.note : nx.held.length ? nx.held.length + ' rows still need geocoding' : 'file complete'));
    }
    if (!more) pending = null; renderPreview(); renderHistory();
    DF.toast(rec.processed + ' pins on the map');
    return rec;
  }
  // Rep picker = roster + reps named in the CSV being previewed + reps already on the map (nothing hardcoded in source)
  function reps() {
    const out = DF.roster.all().map(r => ({ key: r.id, name: r.name + ' (' + r.role + ')' }));
    const add = k => { k = String(k || '').trim().toLowerCase(); if (k && !out.some(x => x.key === k)) out.push({ key: k, name: k }); };
    (pending ? pending.rows : []).forEach(r => add(r.lead.assigned_rep_email));
    DF.sync.all().forEach(r => add(r.assigned_rep_email));
    return out;
  }
  const history = () => DF.sync.meta('imports') || [];
  function renderHistory() {
    const h = history();
    $('#imports-body').innerHTML = h.map((r, i) => '<tr><td>' + DF.esc(r.file) + '<small><span class="imp-status imp-' + (r.status === 'Completed' ? 'ok' : 'warn') + '">' + DF.esc(r.status) + '</span> · ' + DF.esc(DF.roster.name(r.by)) + '</small></td><td>' + DF.fmtTime(r.created) +
      '</td><td>' + (r.added || 0) + '</td><td>' + (r.updated || 0) +
      '</td><td>' + (r.status !== 'Undone' && r.status !== 'Deleted' && ((r.ids || []).length || (r.updatedIds || []).length) ? '<button type="button" class="btn danger del-batch" data-i="' + i + '">Undo</button>' : '') + '</td></tr>').join('') ||
      '<tr><td colspan="5" class="empty">No imports yet</td></tr>';
    DF.$$('#imports-body .del-batch').forEach(b => b.addEventListener('click', () => undoImport(+b.dataset.i)));
    return h;
  }
  // Undo import: soft-delete the doors it ADDED (kept in history) and put the doors it UPDATED back the way they were
  async function undoImport(i) {
    const h = history(), rec = h[i]; if (!rec || !DF.isManager() || rec.status === 'Undone') return 0;
    const n = DF.sync.removeMany(rec.ids || [], 'undo import ' + rec.id).length, before = DF.sync.meta('imp_before_' + rec.id) || {};
    const back = Object.values(before); if (back.length) await DF.sync.restore(back.map(r => Object.assign({}, r, { updated_at: new Date().toISOString() })));
    if (rec.gate && GT) {                                                      // an undone gate step is re-doable: its rows go back to pending
      const g = gates(), st = Object.assign(GT.fresh(), g[rec.gate.key] || {}); st.lines = st.lines.filter(l => !rec.gate.lines.includes(l));
      if (rec.gate.stage === 'TEST_10') { st.test_done = false; st.confirmed = false; } else if (rec.gate.stage === 'BATCH') st.batches = Math.max(0, st.batches - 1);
      g[rec.gate.key] = st; await DF.sync.setMeta('import_gates', g);
    }
    rec.status = 'Undone'; rec.undone = { removed: n, restored: back.length, at: new Date().toISOString() }; await DF.sync.setMeta('imports', h);
    DF.sync.flush(); renderHistory(); DF.map.refresh(); $('#import-report').textContent = rec.file + ' undone: ' + n + ' doors removed · ' + back.length + ' put back';
    DF.toast('Import undone: ' + n + ' removed, ' + back.length + ' put back'); return { removed: n, restored: back.length };
  }
  const deleteBatch = undoImport;
  let armedClear = false;
  function clearTurf() {               // owner only, two taps: soft-delete every pin in the active campaign (All Campaigns = everything)
    if (!DF.isOwner()) return 0;
    const list = DF.sync.all().filter(DF.inCampaign).map(r => r.lead_id);
    if (!armedClear) { armedClear = true; $('#clear-turf').textContent = 'Tap again: delete ' + list.length + ' pins'; setTimeout(() => { armedClear = false; $('#clear-turf').textContent = 'Clear all doors'; }, 3000); return 0; }
    armedClear = false; $('#clear-turf').textContent = 'Clear all doors';
    const n = DF.sync.removeMany(list, 'clear all turf').length; DF.map.refresh(); DF.toast(n + ' pins cleared (kept in history)'); return n;
  }
  // ---- export: the 19 SalesRabbit columns + Campaign (first 19 identical, so SalesRabbit maps by header) ----
  const pad = n => String(n).padStart(2, '0');
  const stamp = iso => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  function exportRows(leads) {
    return leads.map(r => {
      const rr = DF.roster.get(r.assigned_rep_email), note = String(r.rep_note || ''), biz = (note.match(/Business: ([^·]+)/) || [])[1] || '';
      return [/@/.test(r.assigned_rep_email) ? r.assigned_rep_email : rr && rr.email || '', rr ? rr.name : '', (DF.sync.BY_CODE[r.status_code] || { short: r.status_code }).short, biz.trim(),
        r.first_name, r.last_name, r.phone, r.email, r.address, r.apt, r.city, r.state, r.zip, 'US', r.lat, r.lng, note.replace(/\s*·?\s*Business: [^·]+/, '').trim(), stamp(r.appt_at), stamp(r.created_at), r.campaign];
    });
  }
  function exportCsv(leads, label) { return DF.exporter.doorsCsv(leads, label); }
  function exportSalesRabbit(leads, label) {
    const head = SR_HEADERS.concat(['Campaign']), csv = [head].concat(exportRows(leads)).map(r => r.map(v => csvCell(v == null ? '' : v)).join(',')).join('\r\n') + '\r\n';
    const filename = String(DF.brand.shortName).replace(/[^A-Za-z0-9]+/g, '-') + '_SR-format_' + String(label || 'Export').replace(/[^A-Za-z0-9]+/g, '-') + '_' + new Date().toISOString().slice(0, 10) + '.csv';
    download(csv, filename); DF.toast(leads.length + ' leads exported'); return { filename, header: head, rows: leads.length, csv };
  }
  function download(text, name) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  const downloadSample = () => download(sampleCsv(), 'Canvassing_Import_Sample.csv');
  function renderCampaignSelect() {}
  function readFile(file) { if (!file) return; const fr = new FileReader(); fr.onload = () => preview(fr.result, file.name); fr.readAsText(file); }

  function init() {
    const zone = $('#drop-zone'), input = $('#csv-input');
    ['dragenter', 'dragover'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.add('hover'); }));
    ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.remove('hover'); }));
    zone.addEventListener('drop', e => readFile(e.dataTransfer.files[0]));
    zone.addEventListener('click', () => input.click());
    input.addEventListener('change', () => { readFile(input.files[0]); input.value = ''; });
    $('#sample-csv').addEventListener('click', e => { e.preventDefault(); downloadSample(); });
    DF.$$('.pv-tab').forEach(t => t.addEventListener('click', () => { filter = t.dataset.filter; renderPreview(); }));
    $('#pv-assign').addEventListener('change', e => assignBlanks(e.target.value));
    $('#pv-submit').addEventListener('click', submit);
    $('#pv-confirm').addEventListener('click', confirmTest);
    $('#pv-geo-csv').addEventListener('click', () => downloadGeocode());
    $('#pv-cancel').addEventListener('click', () => { pending = null; if (DF.geoimport) DF.geoimport.reset(); renderPreview(); });
    $('#pv-dup').addEventListener('change', renderPreview);
    $('#clear-turf').addEventListener('click', clearTurf);
    DF.bus.on('tab:changed', t => { if (t === 'admin') renderHistory(); });
  }

  DF.imports = { init, confirmTest, geocodeCsv, downloadGeocode, gatePlan: () => (pending && gatesOn() ? GT.plan(pending.rows, gstate()) : null), reps, deleteBatch, undoImport, remap, renderHistory, exportSalesRabbit, clearTurf, exportCsv, exportRows, renderCampaignSelect, SR_HEADERS, parseCsv, mapHeaders, analyze, parseDate, preview, submit, assignBlanks, history, sampleCsv, renderPreview,
    setFilter: f => { filter = f; return renderPreview(); }, pending: () => pending };
})();
