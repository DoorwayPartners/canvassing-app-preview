// Canvassing App 3.0 — CardPlus (from Doorway Field 2.6.1): ← Prev | Next Door → (nearest un-knocked New door, same street first; also run by
// auto-next after each status), tap-to-copy address, Call / Text (tel: / sms:, template = config SMS_TEMPLATE), navigation, one-line today count.
(function () {
  'use strict';
  const DF = window.DF;
  const $ = s => DF.$(s);
  let back = [], stepping = false;
  const streetOf = r => String(r.address || '').toUpperCase().replace(/^\s*[\d-]+[A-Z]?\s+/, '').trim();
  const dist = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180));
  const digits = p => String(p || '').replace(/[^\d+]/g, '');
  const title = s => String(s || '').toLowerCase().replace(/(^|[\s-])[a-z]/g, c => c.toUpperCase());
  function smsText(r) {                                                  // config SMS_TEMPLATE: {first} {street} {company}; the rep edits it in Messages before sending
    const first = String(r.first_name || '').trim().split(/\s+/)[0];
    return String(DF.cfg.SMS_TEMPLATE).replace('{first}', first ? title(first) : 'there').replace('{street}', title(streetOf(r)) || 'your street').replace('{company}', (DF.brand && DF.brand.company) || '');
  }
  const smsHref = r => 'sms:' + digits(r.phone) + '?body=' + encodeURIComponent(smsText(r));
  const addrLine = r => [String(r.address || '') + (r.apt ? ' ' + r.apt : ''), r.city, [r.state, r.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');

  // ---- Next Door: nearest New door not yet stepped through, on the same street when there is one ----
  function nextDoor(id) {
    const r = DF.sync.get(id); if (!r) return null;
    const pool = DF.sync.all().filter(x => x.lead_id !== id && x.status_code === 'NEW' && DF.map.visible(x) && !back.includes(x.lead_id));
    const same = pool.filter(x => streetOf(x) === streetOf(r)), list = same.length ? same : pool;
    return list.sort((a, b) => dist(r, a) - dist(r, b))[0] || null;
  }
  function go(id) {
    const r = DF.sync.get(id); if (!r) return;
    stepping = true; DF.map.select([id]); DF.bus.emit('pin:selected', id);
    DF.map.moved = true; DF.map.instance.easeTo({ center: [r.lng, r.lat], duration: 300 });
  }
  function next(opts) {
    const cur = DF.card.current(), n = cur && nextDoor(cur);
    if (!n) { if (!(opts && opts.auto)) DF.toast('No unknocked doors left nearby'); return null; }
    back.push(cur); go(n.lead_id); return n.lead_id;
  }
  function prev() { const id = back.pop(); if (id) go(id); return id || null; }

  // ---- one-line today count on the card (this rep, field taps today; bulk + undone taps don't count): doors once per door ----
  function score() {
    const day = new Date().toDateString(), evs = DF.sync.events(), undone = new Set(evs.filter(e => e.undo_of).map(e => e.undo_of)), doors = new Set(), c = { doors: 0, contacts: 0, sales: 0 };
    evs.forEach(e => {
      if (e.type !== 'status' || e.source === 'bulk' || undone.has(e.event_id) || e.rep !== DF.auth.id || new Date(e.device_ts).toDateString() !== day || !DF.sync.knock(e.to)) return;
      if (!doors.has(e.lead_id)) { doors.add(e.lead_id); c.doors++; } if (DF.sync.contact(e.to)) c.contacts++; if (e.to === 'SOLD') c.sales++;
    });
    $('#card-today').textContent = 'Today · ' + c.doors + ' doors · ' + c.contacts + ' contacts · ' + c.sales + ' sales';
    return c;
  }

  function paint(r) {
    const ph = digits(r.phone);
    $('#card-nav').href = 'https://maps.google.com/?daddr=' + r.lat + ',' + r.lng;
    $('#card-call').hidden = $('#card-text').hidden = !ph;
    if (ph) { $('#card-call').href = 'tel:' + ph; $('#card-text').href = smsHref(r); }
    $('#card-prev').disabled = !back.length;
    score();
  }
  function copy(text, el) {
    const flash = () => { if (el) { el.classList.add('copied'); setTimeout(() => el.classList.remove('copied'), 1200); } };
    const w = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard'));
    return w.then(() => { flash(); return true; }, () => { DF.toast('Copy blocked here: long-press the text to copy'); return false; });
  }
  function init() {
    $('#card-next').addEventListener('click', next);
    $('#card-prev').addEventListener('click', prev);
    $('#card-address').addEventListener('click', () => copy($('#card-address').textContent, $('#card-address')));
    DF.bus.on('card:painted', paint);
    DF.bus.on('pin:selected', () => { if (!stepping) back = []; stepping = false; });   // a manual pin tap starts a new walk
  }

  DF.cardplus = { init, nextDoor, next, prev, score, copy, streetOf, addrLine, smsText, smsHref };
})();
