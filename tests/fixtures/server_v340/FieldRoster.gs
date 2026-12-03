// Doorway Field API 1.2.2 — FieldRoster (same Apps Script project as FieldApi.gs): merge-safe roster sync + 6-digit PIN policy for new PINs.
// Merge rules (an offline / stale Owner device can never deactivate or roll back active reps):
//   1) A rep MISSING from a client roster list is never touched (absence is not deactivation).
//   2) Each Roster row carries updated_at (server clock) + rev (integer, +1 per applied write). A client profile is applied only when it CHANGES
//      something AND is newer: its base rev is current (p.rev >= row.rev) OR its own edit stamp (p.updated_at) is later than the row's updated_at.
//      Otherwise the server row wins and the id is returned in roster_conflicts.
//   3) Deactivation needs an explicit active:false AND an edit stamp later than the row (and, when sent, a current base rev). Owner rows never.
//   4) A PIN hash in a roster list only replaces the server PIN when the profile says when it was set (pin_set_at) and that is later than Roster.pin_at,
//      so a stale device can never roll back a PIN a rep changed themselves.
// PIN policy (1.2.2): every NEW PIN (new rep, invite, pin_set, Owner reset) must be 6 digits. The server only ever sees FNV hashes, so it requires the
// client's pin_digits: 6 declaration AND refuses any hash that equals a 4- or 5-digit PIN for that rep id. Existing PIN hashes keep working until changed.
var FR = { PIN_DIGITS: 6, LEGACY_MAX: 5 };

function frMs_(v) {
  if (v && typeof v.getTime === 'function') return v.getTime();                                        // Date cell
  if (typeof v === 'number') return v;
  var t = Date.parse(String(v || '')); return isFinite(t) ? t : 0;
}
function frRev_(v) { var n = Number(v); return isFinite(n) && n > 0 ? Math.floor(n) : 0; }
// true when pinHash equals repId + any 4..LEGACY_MAX digit PIN (≈110k FNV hashes, ~0.2 s; only runs when a PIN actually changes)
function frShortPin_(repId, pinHash) {
  for (var d = 4; d <= FR.LEGACY_MAX; d++) {
    var max = Math.pow(10, d), pad = String(max).slice(1);
    for (var i = 0; i < max; i++) if (faPinHash_(repId + ':' + (pad + i).slice(-d)) === pinHash) return true;
  }
  return false;
}
// a NEW pin hash is acceptable only with the 6-digit declaration and when it is not a short PIN
function frPinOk_(repId, pinHash, digits) {
  return /^[0-9a-f]{16}$/.test(String(pinHash || '')) && Number(digits) === FR.PIN_DIGITS && !frShortPin_(repId, String(pinHash));
}
function frProfileRow_(p, cur, id, owner) {
  return { rep_id: id, name: String(p.name || cur.name || id).slice(0, 40), role: owner ? 'Owner' : (p.role === 'Manager' ? 'Manager' : 'Agent'), team: String(p.team || '').slice(0, 40),
    campaigns: (Array.isArray(p.campaigns) ? p.campaigns : []).map(String).join('|'), color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : (cur.color || '#888888') };
}
// list = client roster; returns { applied: [], conflicts: [], pin_rejected: [] }
function faApplyRoster_(list, now) {
  var rows = faRows_('Roster'), by = {}, out = { applied: [], conflicts: [], pin_rejected: [] }, ts = faIso_(now);
  rows.forEach(function (x) { by[x.rep_id] = x; });
  (Array.isArray(list) ? list : []).forEach(function (p) {
    var id = String((p && p.id) || '').toLowerCase(); if (!/^[a-z0-9-]{1,40}$/.test(id)) return;
    var cur = by[id], owner = (cur && cur.role === 'Owner') || id === FA.OWNER_ID, want = frProfileRow_(p, cur || {}, id, owner);
    var hasPin = /^[0-9a-f]{16}$/.test(p.pin || ''), pinAt = frMs_(p.pin_set_at);
    if (!cur) {                                                                                          // brand-new rep: always added (active)
      var okPin = hasPin && frPinOk_(id, p.pin, p.pin_digits); if (hasPin && !okPin) out.pin_rejected.push(id);
      var nr = Object.assign(want, { pin_hash: okPin ? p.pin : '', active: p.active !== false || owner, updated_at: ts, emails: '', rev: 1, pin_at: okPin ? ts : '' });
      faWrite_('Roster', 0, nr); by[id] = nr; out.applied.push(id); return;
    }
    var rowRev = frRev_(cur.rev), rowAt = frMs_(cur.updated_at), stampNewer = frMs_(p.updated_at) > rowAt;
    var hasRev = p.rev !== undefined && p.rev !== null && p.rev !== '', baseCurrent = hasRev && frRev_(p.rev) >= rowRev, newer = baseCurrent || stampNewer;
    var next = Object.assign({}, cur), dirty = false, conflict = false;
    if (['name', 'role', 'team', 'campaigns', 'color'].some(function (k) { return String(want[k]) !== String(cur[k]); })) {
      if (newer) { Object.assign(next, want); dirty = true; } else conflict = true;                      // server wins unless the client write is newer
    }
    if (typeof p.active === 'boolean' && p.active !== faActive_(cur) && !owner) {                       // explicit (de)activation only, never by omission
      var allowed = p.active ? newer : stampNewer && (!hasRev || baseCurrent);
      if (allowed) { next.active = p.active; dirty = true; } else conflict = true;
    }
    if (hasPin && String(p.pin) !== String(cur.pin_hash || '') && pinAt > frMs_(cur.pin_at)) {          // a PIN change rides only with its own newer stamp
      if (frPinOk_(id, p.pin, p.pin_digits)) { next.pin_hash = p.pin; next.pin_at = ts; dirty = true; } else out.pin_rejected.push(id);
    }
    if (conflict) out.conflicts.push(id);
    if (!dirty) return;
    next.updated_at = ts; next.rev = rowRev + 1;
    faWrite_('Roster', cur._row, next); by[id] = next; out.applied.push(id);
  });
  return out;
}
// a rep sets / changes their own PIN (pin_set event): 6 digits required
function frPinSet_(e, who, ts) {
  if (!frPinOk_(who.rep, e.pin_hash, e.pin_digits)) return false;
  var me = faRows_('Roster').filter(function (x) { return x.rep_id === who.rep; })[0];
  if (me) { me.pin_hash = e.pin_hash; me.pin_at = ts; me.updated_at = ts; me.rev = frRev_(me.rev) + 1; faWrite_('Roster', me._row, me); }
  return true;
}
