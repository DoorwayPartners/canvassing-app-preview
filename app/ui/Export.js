// Canvassing App 3.0 — Export (Me › Export, Team, List, Lasso): two CSV files. Doors = one row per door (current status, pack, LUID, lat/lng,
// first / last knock, knock count). Activity = one row per disposition (who, when, from → to, source, GPS distance) — from the server for every rep
// (managers) or your own taps (reps), else this phone. Filters: dates, rep, pack / area, status. Excel-safe: UTF-8 BOM, CRLF, zip / LUID / phone as text.
(function () {
  'use strict';
  const DF = window.DF;
  const $ = s => DF.$(s);
  let kind = 'doors';
  const pad = n => String(n).padStart(2, '0');
  const local = iso => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const txt = v => v === '' || v == null ? '' : '="' + String(v).replace(/"/g, '""') + '"';   // Excel keeps leading zeros
  const cell = v => /[",\r\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v == null ? '' : v);
  const st = c => (DF.sync.BY_CODE[c] || { label: c || '' }).label;
  function window_() {
    const r = $('#ex-range').value, d = new Date(); d.setHours(0, 0, 0, 0);
    if (r === 'all') return ['', ''];
    if (r === 'today') return [d.toISOString(), ''];
    if (r === 'week') return [DF.sync.weekStart(), ''];
    if (r === '30') { d.setDate(d.getDate() - 30); return [d.toISOString(), '']; }
    const f = $('#ex-from').value, t = $('#ex-to').value;
    return [f ? new Date(f + 'T00:00').toISOString() : '', t ? new Date(t + 'T23:59:59').toISOString() : ''];
  }
  const filt = () => ({ rep: DF.isManager() ? $('#ex-rep').value : DF.auth.id, pack: $('#ex-pack').value, status: $('#ex-status').value, win: window_() });
  function knocks() { const m = {}; DF.sync.events().forEach(e => { if (e.type === 'status' && DF.sync.knock(e.to)) (m[e.lead_id] = m[e.lead_id] || []).push(e.device_ts); }); return m; }
  function doors(f, leads) {
    const k = knocks(), [from, to] = f.win;
    return (leads || DF.sync.all()).filter(r => (DF.isManager() || DF.filters.repKey(r) === DF.auth.id) && (!f.rep || DF.filters.repKey(r) === f.rep) && (!f.pack || (r.pack_id || '(none)') === f.pack) && (!f.status || r.status_code === f.status))
      .map(r => { const t = (k[r.lead_id] || []).concat(r.last_knock_at ? [r.last_knock_at] : []).sort(); return { r, first: t[0] || '', last: t[t.length - 1] || '', n: (k[r.lead_id] || []).length }; })
      .filter(x => !from || (x.last && x.last >= from && (!to || x.last <= to)));
  }
  const DOOR_HEAD = ['lead_id', 'pack_id', 'luid', 'address', 'apt', 'city', 'state', 'zip', 'lat', 'lng', 'status_code', 'status', 'rep_id', 'rep_name', 'first_knock_local', 'last_knock_local', 'last_knock_iso', 'knock_count', 'appt_at_local', 'phone', 'first_name', 'last_name', 'note', 'created_at', 'updated_at'];
  const doorRow = x => { const r = x.r; return [r.lead_id, r.pack_id, txt(r.luid), r.address, r.apt, r.city, r.state, txt(r.zip), r.lat, r.lng, r.status_code, st(r.status_code), DF.filters.repKey(r), DF.roster.name(r.assigned_rep_email),
    local(x.first), local(x.last), x.last, x.n, local(r.appt_at), txt(r.phone), r.first_name, r.last_name, r.rep_note, r.created_at, r.updated_at]; };
  const ACT_HEAD = ['event_id', 'device_local', 'device_iso', 'server_iso', 'rep_id', 'rep_name', 'lead_id', 'pack_id', 'luid', 'address', 'lat', 'lng', 'from_status', 'to_status', 'source', 'undone', 'distance_ft'];
  async function activity(f) {
    const [from, to] = f.win, fixes = {}; DF.sync.events().forEach(e => { if (e.type === 'gps_fix') fixes[e.ref] = e.ft; });
    const url = DF.sync.syncUrl(), sess = (DF.store.get('session', null) || {}).token;
    if (url && sess && navigator.onLine !== false) {
      try {
        const j = await (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'events', session: sess, rep: f.rep, pack: f.pack, status: f.status, from, to }) })).json();
        if (j.ok) return { src: 'server', rows: j.data.map(e => [e.event_id, local(e.device_ts), e.device_ts, e.server_ts, e.rep_id, DF.roster.name(e.rep_id), e.lead_id, e.pack_id, txt(e.luid), e.address, e.lat, e.lng, e.from, e.to, e.source, e.undone ? 'yes' : '', fixes[e.event_id] == null ? '' : fixes[e.event_id]]) };
      } catch (e) { /* offline: fall back to this phone */ }
    }
    const undone = new Set(DF.sync.events().filter(e => e.undo_of).map(e => e.undo_of));
    return { src: 'phone', rows: DF.sync.events().filter(e => e.type === 'status' && (!f.rep || e.rep === f.rep) && (!from || e.device_ts >= from) && (!to || e.device_ts <= to) && (!f.status || e.to === f.status))
      .map(e => ({ e, l: DF.sync.get(e.lead_id) || {} })).filter(x => !f.pack || (x.l.pack_id || '(none)') === f.pack)
      .map(({ e, l }) => [e.event_id, local(e.device_ts), e.device_ts, '', e.rep, DF.roster.name(e.rep), e.lead_id, l.pack_id || '', txt(l.luid), l.address || '', l.lat, l.lng, e.from, e.to, e.source || '', undone.has(e.event_id) ? 'yes' : '', fixes[e.event_id] == null ? '' : fixes[e.event_id]]) };
  }
  function csv(head, rows) { return '\uFEFF' + [head].concat(rows).map(r => r.map(v => /^="/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : cell(v)).join(',')).join('\r\n') + '\r\n'; }
  function download(text, name) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  const fileName = label => String((DF.brand && DF.brand.shortName) || 'Canvassing').replace(/[^A-Za-z0-9]+/g, '-') + '_' + label + '_' + new Date().toISOString().slice(0, 10) + '.csv';
  async function build(k) {
    const f = filt();
    if ((k || kind) === 'doors') { const rows = doors(f).map(doorRow); return { kind: 'doors', head: DOOR_HEAD, rows, src: 'phone', csv: csv(DOOR_HEAD, rows) }; }
    const a = await activity(f); return { kind: 'activity', head: ACT_HEAD, rows: a.rows, src: a.src, csv: csv(ACT_HEAD, a.rows) };
  }
  async function run() { const b = await build(); download(b.csv, fileName(b.kind === 'doors' ? 'Doors' : 'Activity')); DF.toast(b.rows.length + ' rows exported' + (b.kind === 'activity' ? ' (' + (b.src === 'server' ? 'all synced taps' : 'this phone') + ')' : '')); return b; }
  function count() { if (kind === 'doors') $('#ex-count').textContent = doors(filt()).length + ' doors match'; else $('#ex-count').textContent = 'Activity: every disposition in the date range'; }
  function open() {
    const packs = Array.from(new Set(DF.sync.all().map(r => r.pack_id || '(none)'))).sort();
    $('#ex-pack').innerHTML = '<option value="">All packs / areas</option>' + packs.map(p => '<option>' + DF.esc(p) + '</option>').join('');
    $('#ex-status').innerHTML = '<option value="">All statuses</option>' + DF.sync.STATUS.map(s => '<option value="' + s.code + '">' + DF.esc(s.label) + '</option>').join('');
    $('#ex-rep').innerHTML = '<option value="">All reps</option>' + DF.roster.all().map(r => '<option value="' + DF.esc(r.id) + '">' + DF.esc(r.name) + '</option>').join('');
    count(); DF.openModal('modal-export');
  }
  // Lasso / List: export exactly these doors as the Doors file
  function doorsCsv(leads, label) { const rows = doors({ rep: '', pack: '', status: '', win: ['', ''] }, leads).map(doorRow); download(csv(DOOR_HEAD, rows), fileName(label || 'Doors')); DF.toast(rows.length + ' doors exported'); return { rows: rows.length }; }
  function init() {
    DF.$$('.ex-seg button').forEach(b => b.addEventListener('click', () => { kind = b.dataset.ex; DF.$$('.ex-seg button').forEach(x => x.classList.toggle('on', x === b)); count(); }));
    $('#ex-range').addEventListener('change', () => { $('#ex-custom').hidden = $('#ex-range').value !== 'custom'; count(); });
    ['#ex-rep', '#ex-pack', '#ex-status', '#ex-from', '#ex-to'].forEach(s => $(s).addEventListener('change', count));
    $('#ex-csv').addEventListener('click', run);
  }
  DF.exporter = { init, open, build, run, doorsCsv, csv, DOOR_HEAD, ACT_HEAD, setKind: k => { kind = k; } };
})();
