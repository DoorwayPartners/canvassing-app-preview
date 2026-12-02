// Canvassing App 3.0 — BottomCard (from Doorway Field 2.6.1): slide-up door card. 6 big status buttons + More (config BUTTONS / MORE), Not Home
// counts up on its own (NH1 → NH2 → NH3), 1-tap flow: tap a status → 5 s Undo → the next door opens by itself (Me › Auto-next). One Schedule
// button (appointment or callback), Sale sheet (config SOLD_FIELDS), Notes, Lead Detail (Info | Notes & History, append-only, GPS distance).
(function () {
  'use strict';
  const DF = window.DF;
  let current = null, armedLock = null;
  const $ = s => DF.$(s);
  const st = code => DF.sync.BY_CODE[code] || { label: code, short: code, icon: '?' };
  const fullName = r => [r.first_name, r.last_name].join(' ').trim();
  const addr = r => r.address + (r.apt ? ' ' + r.apt : '');
  const FIELD = ['tap', 'stamp', 'wheel'];          // field actions get a GPS proximity fix; bulk/lasso/list actions do not

  // ---- GPS proximity: one foreground fix right after the tap, appended as its own immutable event (feet only, no coordinates kept) ----
  function haversine(a, b) {
    const R = 6371000, rad = x => x * Math.PI / 180, dLat = rad(b[1] - a[1]), dLng = rad(b[0] - a[0]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function captureGps(ev) {
    const lead = DF.sync.get(ev.lead_id); if (!lead) return Promise.resolve(null);
    if (DF.gps && DF.gps.nudge) DF.gps.nudge();
    return DF.tools.locateFresh(800).then(fix => DF.sync.append({ type: 'gps_fix', ref: ev.event_id, lead_id: ev.lead_id, campaign: ev.campaign,
      ft: fix ? Math.round(haversine(fix.ll, [lead.lng, lead.lat]) * 3.281) : null, acc_ft: fix ? Math.round(fix.acc * 3.281) : null, gps: fix ? 'ok' : 'unavailable', fix: fix ? fix.fix : 'none', age_s: fix ? fix.age_s : null }));
  }

  // ---- the one disposition path (card tap, Rapid-Stamp, wheel, lasso, list bulk) ----
  function dispose(id, code, opts) {
    opts = opts || {};
    const t0 = performance.now(), r = DF.sync.get(id); if (!r || r.status_code === code && opts.source !== 'tap') return null;
    if (st(r.status_code).lock && code !== r.status_code && !opts.force) {
      if (!FIELD.includes(opts.source || 'tap')) return null;                         // bulk actions skip soft-locked pins
      if (armedLock !== id + code) { armedLock = id + code; DF.toast(st(r.status_code).label + ' is locked: tap ' + st(code).short + ' again to change'); return null; }
    }
    armedLock = null;
    const ev = DF.sync.mutate(id, { status_code: code }, 'status', { source: opts.source || 'tap' });
    DF.map.setStatus(id, code);
    if (current === id) paintCard(DF.sync.get(id));
    DF.lastFlipMs = performance.now() - t0;
    if (FIELD.includes(opts.source || 'tap')) DF.card.lastGps = captureGps(ev);
    return ev;
  }

  // ---- card ----
  // ---- status buttons: 'NH' = Not Home, counted up from the door's current status; everything else is a real status code ----
  const NH = ['NH1', 'NH2', 'NH3'];
  const nextNH = cur => NH[Math.min(2, NH.indexOf(cur) + 1)];
  const btn = (code, label, icon, cls) => '<button type="button" class="dispo big ' + (cls || '') + ' dispo-' + (code === 'NH' ? 'NH1' : code) + '" data-code="' + code + '"><i>' + DF.esc(icon) + '</i><span>' + DF.esc(label) + '</span></button>';
  function buildMenu() {
    if (DF.doorgrid) return DF.doorgrid.build(flip);                                 // v3.2: big colour grid for the top 5 + grouped "More outcomes" (ui/DoorGrid.js)
    const lab = c => c === 'NH' ? ['Not Home', '?'] : [st(c).label, st(c).icon];
    $('#lead-menu').innerHTML = DF.cfg.BUTTONS.map(c => btn(c, lab(c)[0], lab(c)[1])).join('') +
      '<button type="button" class="dispo big more-btn" id="more-btn" aria-expanded="false"><i>⋯</i><span>More</span></button>' +
      '<div class="more-row" id="more-row" hidden>' + DF.cfg.MORE.map(c => btn(c, st(c).label, st(c).icon, 'small')).join('') + '</div>';
    DF.$$('#lead-menu .dispo[data-code]').forEach(b => b.addEventListener('click', () => flip(b.dataset.code)));
    $('#more-btn').addEventListener('click', () => { const row = $('#more-row'); row.hidden = !row.hidden; $('#more-btn').setAttribute('aria-expanded', String(!row.hidden)); });
  }
  function paintCard(r) {
    $('#card-name').textContent = fullName(r) || 'Homeowner';
    $('#card-status').textContent = st(r.status_code).label;
    $('#card-status').className = 'status-chip chip-' + r.status_code;
    $('#card-address').textContent = addr(r) + ', ' + [r.city, r.state, r.zip].filter(Boolean).join(' ');
    const le = DF.sync.events(r.lead_id).filter(e => e.type === 'note' || e.type === 'status').pop();
    $('#card-last').textContent = le ? 'Last: ' + (le.type === 'note' ? '📝 ' + le.text : st(le.to).short) + ' · ' + DF.firstName(le.rep) + ' · ' + DF.fmtTime(le.device_ts) : '';
    $('#card-meta').textContent = r.campaign + ' · ' + DF.roster.name(r.assigned_rep_email);
    $('#card-appt').textContent = r.appt_at ? 'Appointment / callback ' + DF.fmtTime(r.appt_at) : '';
    $('#card-intel').textContent = r.turf_intel_note || '';
    DF.$$('#lead-menu .dispo[data-code]').forEach(b => b.classList.toggle('on', b.dataset.code === r.status_code || (b.dataset.code === 'NH' && NH.includes(r.status_code))));
    const nh = DF.$('#lead-menu .dispo[data-code="NH"] span'); if (nh) nh.textContent = NH.includes(r.status_code) ? st(r.status_code).label : 'Not Home';
    $('#more-row').hidden = true; $('#more-btn').setAttribute('aria-expanded', 'false');
    DF.bus.emit('card:painted', r);                                       // CardPlus: stepper, Call / Text, nav, scoreboard
  }
  function setMode(mode) {
    const el = $('#card'); if (!el) return;
    el.classList.toggle('open', mode !== 'closed');
    el.classList.toggle('peek', mode === 'peek' || mode === 'closed');
    el.classList.toggle('expanded', mode === 'expanded');
    const more = $('#card-more');
    if (more) { more.textContent = mode === 'expanded' ? 'Show less' : 'Show more'; more.setAttribute('aria-expanded', String(mode === 'expanded')); }
    const id = current; if (id && DF.map.reveal && mode !== 'closed') setTimeout(() => DF.map.reveal(id), 180);
  }
  function open(id) {
    const t0 = performance.now(), r = DF.sync.get(id); if (!r) return;
    clearTimeout(advT); advT = 0; current = id; paintCard(r); setMode('peek');
    DF.lastCardMs = performance.now() - t0;
  }
  function close() { setMode('closed'); current = null; }
  function expand() { if (current) setMode('expanded'); }
  function collapse() { if (current) setMode('peek'); }
  function bindSwipe() {
    const el = $('#card'); if (!el) return;
    let y0 = 0, tracking = false;
    el.addEventListener('touchstart', e => {
      if (e.touches.length !== 1 || !el.classList.contains('open')) return;
      if (!e.target.closest('.grab, .card-head, .card-more, #card-address, #card-name') && el.scrollTop > 0) return;
      y0 = e.touches[0].clientY; tracking = true;
    }, { passive: true });
    el.addEventListener('touchend', e => {
      if (!tracking) return; tracking = false;
      const dy = ((e.changedTouches[0] || {}).clientY || y0) - y0;
      if (dy < -40) expand();
      else if (dy > 40 && el.classList.contains('expanded')) collapse();
      else if (dy > 56) { close(); DF.map.select([]); DF.bus.emit('map:blank'); }
    }, { passive: true });
  }
  const autoNext = () => DF.store.get('auto_next', DF.cfg.FEATURES.autoNext) !== false;
  let advT = 0;                                                            // pending auto-next; any new tap or door pick cancels it
  function advance(id) { clearTimeout(advT); advT = 0; if (autoNext() && current === id) advT = setTimeout(() => { advT = 0; if (current === id && DF.cardplus) DF.cardplus.next({ auto: true }); }, DF.cfg.NEXT_DELAY_MS); }
  function flip(code) {
    if (!current) return null;
    const id = current; if (code === 'NH') code = nextNH(DF.sync.get(id).status_code);
    const ev = dispose(id, code, { source: 'tap' }); if (!ev) return null;
    DF.toast(addr(DF.sync.get(id)) + ' · ' + st(code).label, 'Undo', () => { DF.sync.undo(ev); DF.map.setStatus(id, ev.from); if (current === id) paintCard(DF.sync.get(id)); else { DF.map.select([id]); DF.bus.emit('pin:selected', id); } }, DF.cfg.UNDO_MS);
    if (code === 'SOLD') openForms(); else if (code === 'APPT') openAppt('appointment'); else advance(id);
    return ev;
  }

  // ---- Appointment / Callback + SOLD Forms ----
  function openAppt(kind) {
    const r = DF.sync.get(current); if (!r) return;
    $('#appt-kind').value = kind || 'appointment';
    $('#appt-input').value = r.appt_at ? new Date(new Date(r.appt_at).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
    DF.openModal('modal-appt');
  }
  function saveAppt(e) {
    e.preventDefault(); const v = $('#appt-input').value; if (!v || !current) return;
    DF.sync.mutate(current, { appt_at: new Date(v).toISOString() }, 'appt', { kind: $('#appt-kind').value });
    DF.closeModal('modal-appt'); paintCard(DF.sync.get(current)); DF.toast($('#appt-kind').value === 'callback' ? 'Callback scheduled' : 'Appointment set'); advance(current);
  }
  function buildForms() {
    $('#forms-fields').innerHTML = DF.cfg.SOLD_FIELDS.slice(0, 6).map(f => '<label><span>' + DF.esc(f.label) + (f.required ? ' *' : '') + '</span><input name="' + DF.esc(f.key) + '" type="' + DF.esc(f.type) + '"' + (f.required ? ' required' : '') + '></label>').join('');
  }
  function openForms() { const r = DF.sync.get(current); $('#forms-form').reset(); const n = $('#forms-fields input'), p = $('#forms-fields input[name=phone]'); if (r && n) n.value = fullName(r); if (r && p) p.value = r.phone || ''; DF.openModal('modal-forms'); }
  function saveForms(e) {
    e.preventDefault(); if (!current) return;
    const form = {}; new FormData($('#forms-form')).forEach((v, k) => { form[k] = String(v).trim(); });
    if (DF.sync.get(current).status_code !== 'SOLD') dispose(current, 'SOLD', { source: 'tap', force: true });
    const sev = DF.sync.events(current).filter(x => x.type === 'status' && x.to === 'SOLD').pop();
    DF.sync.mutate(current, {}, 'sold_form', { form, ref: sev ? sev.event_id : '' });     // sale details ride with its SOLD knock event (event log only)
    DF.closeModal('modal-forms'); paintCard(DF.sync.get(current)); DF.toast('Sale saved 🎉'); advance(current);
  }
  function saveNote(text, id) {
    id = id || current; text = String(text || '').trim().slice(0, 500); if (!text || !id) return;
    DF.sync.mutate(id, { rep_note: text }, 'note', { text });
    DF.toast('Note saved'); if ($('#details').classList.contains('open')) renderDetails('history');
  }

  // ---- Lead Detail: Info | Notes & History ----
  function describe(e, fixes) {
    const who = DF.roster.name(e.rep), f = fixes[e.event_id];
    const gps = e.type === 'status' ? (f ? (f.gps === 'ok' ? ' · 📍 ' + f.ft + ' ft from pin (±' + f.acc_ft + ' ft' + (f.fix === 'cached' ? ', cached fix ' + f.age_s + ' s old' : '') + ')' : ' · 📍 no GPS fix') : FIELD.includes(e.source) ? ' · 📍 locating…' : ' · ' + (e.source || 'bulk')) : '';
    const what = e.type === 'status' ? st(e.from).short + ' → ' + st(e.to).short : e.type === 'undo' ? 'Undo' + (e.to ? ' → ' + st(e.to).short : '')
      : e.type === 'assign' ? 'Assigned ' + DF.roster.name(e.prev_rep) + ' → ' + DF.roster.name(e.patch.assigned_rep_email) : e.type === 'appt' ? (e.kind === 'callback' ? 'Callback ' : 'Appointment ') + DF.fmtTime(e.patch.appt_at)
      : e.type === 'sold_form' ? 'SOLD order captured' : e.type === 'note' ? 'Note added' : e.type === 'create' ? 'Pin dropped (' + (e.how || 'map') + ')' : e.type === 'delete' ? 'Deleted' : e.type === 'move_pin' ? (e.how === 'undo' ? 'Pin move undone' : 'Pin moved ' + Math.round(e.moved_m || 0) + ' m (' + (e.how === 'address' ? 'to the address point' : 'by hand') + ')') : e.type;
    const badge = (e.type === 'status' || e.type === 'undo') && e.to ? '<span class="status-chip chip-' + DF.esc(e.to) + '">' + DF.esc(st(e.to).short) + '</span> ' : e.type === 'note' ? '<span class="status-chip note-chip">Note</span> ' : '';
    return '<li class="h-' + DF.esc(e.type) + '"><time>' + DF.fmtTime(e.device_ts) + ' · ' + DF.esc(who) + ' · ' + DF.esc(e.campaign || '') + '</time><p>' + badge + DF.esc(e.type === 'note' ? e.text || '' : what + gps) + '</p></li>';
  }
  function renderDetails(tab) {
    const r = DF.sync.get(current); if (!r) return;
    tab = tab || 'info';
    DF.$$('.dtab').forEach(b => b.classList.toggle('active', b.dataset.dtab === tab));
    const body = $('#details-body'), all = DF.sync.events(r.lead_id), evs = all.filter(e => e.type !== 'gps_fix').slice().reverse();
    $('#details-title').textContent = addr(r);
    if (tab === 'info') {
      const rows = [['First Name', r.first_name], ['Last Name', r.last_name], ['Phone', r.phone], ['Email', r.email], ['Address', r.address], ['Apt', r.apt], ['City', r.city], ['Zip', r.zip],
        ['Pack', r.pack_id], ['LUID', r.luid], ['Assigned Rep', DF.roster.name(r.assigned_rep_email)], ['Appointment', DF.fmtTime(r.appt_at)], ['Created', DF.fmtTime(r.created_at)], ['Last knock', DF.fmtTime(r.last_knock_at)], ['Notes from file', r.turf_intel_note]]
        .concat(Object.keys(r.extra || {}).slice(0, 12).map(k => [k, r.extra[k]]));
      body.innerHTML = '<dl class="info">' + rows.map(x => '<dt>' + x[0] + '</dt><dd>' + (DF.esc(x[1]) || '—') + '</dd>').join('') + '</dl>' +
        '<div class="pv-actions"><button type="button" class="btn" id="d-appt">Schedule</button>' + (DF.isManager() ? '<button type="button" class="btn danger" id="d-delete">Delete</button>' : '') + '</div>';
      $('#d-appt').addEventListener('click', () => openAppt('appointment'));
      const del = $('#d-delete'); if (del) del.addEventListener('click', () => { DF.sync.removeMany([r.lead_id], 'detail'); DF.map.refresh(); DF.closeModal('details'); close(); DF.toast('Lead deleted (kept in history)'); });
    } else {                                                          // Notes & History: one newest-first feed + Add Note (no status change needed)
      const fixes = {}; all.filter(e => e.type === 'gps_fix').forEach(e => { fixes[e.ref] = e; });
      body.innerHTML = '<form class="note-bar" id="d-note-form"><input id="d-note" maxlength="500" placeholder="Add a note..." aria-label="Add a note"><button class="btn primary" type="submit">Save</button></form>' +
        '<h4>Notes &amp; Activity History</h4><p class="muted small">Append-only. GPS = distance from the pin when the status was tapped.</p><ul class="timeline">' +
        (evs.map(e => describe(e, fixes)).join('') || '<li class="empty">No notes or activity yet</li>') + '</ul>';
      $('#d-note-form').addEventListener('submit', ev => { ev.preventDefault(); saveNote($('#d-note').value); });
    }
  }

  function init() {
    buildMenu(); buildForms();
    $('#card-close').addEventListener('click', () => { close(); DF.map.select([]); });
    $('#card-more').addEventListener('click', () => { if ($('#card').classList.contains('expanded')) collapse(); else expand(); });
    bindSwipe();
    $('#card-details').addEventListener('click', () => { if (!current) return; DF.openModal('details'); renderDetails('info'); });
    $('#card-appt-btn').addEventListener('click', () => openAppt('appointment'));
    $('#card-note-form').addEventListener('submit', e => { e.preventDefault(); saveNote($('#card-note').value); $('#card-note').value = ''; });
    $('#appt-form').addEventListener('submit', saveAppt);
    $('#forms-form').addEventListener('submit', saveForms);
    DF.$$('.dtab').forEach(b => b.addEventListener('click', () => renderDetails(b.dataset.dtab)));
    DF.bus.on('pin:selected', open);
    DF.bus.on('map:blank', close);
    DF.bus.on('statuses:changed', () => { buildMenu(); if (current) paintCard(DF.sync.get(current)); });
    DF.bus.on('sync:state', s => { const n = DF.sync.queueSize(), dot = s === 'synced' ? 'ok' : s === 'syncing' ? 'busy' : s === 'local' ? 'local' : 'wait';
      $('#sync-state').className = 'sync-dot dot-' + dot; $('#sync-state').setAttribute('aria-label', 'Sync: ' + s + (n ? ', ' + n + ' waiting' : ''));
      $('#sync-queue').textContent = n ? String(n) : ''; DF.syncLabel = s; });
  }

  DF.card = { init, open, close, expand, collapse, flip, dispose, nextNH, buildMenu, saveNote, renderDetails, haversine, current: () => current, advancePending: () => !!advT, lastGps: null };
})();
