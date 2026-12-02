// Doorway Field API 1.2.1 — FieldGuard (same Apps Script project as FieldApi.gs).
// 1) Lead ownership = assigned_rep_email equals the rep id OR one of the rep's legacy emails (Roster.emails, "|"-separated; filled by the Owner in the
//    sheet), or the rep created the lead. Legacy email-assigned leads (e.g. CSV imports) therefore reach the right Agent, shown as the rep id.
// 2) Agents may only change disposition / contact fields on leads they own. Anything else (assigned_rep_email, campaign, address, coordinates, _deleted …)
//    is dropped server-side; an event on someone else's lead is accepted (so the outbox clears), logged, never applied, and the lead id comes back in gone.
var FG = { AGENT_KEYS: { status_code: 1, rep_note: 1, appt_at: 1, first_name: 1, last_name: 1, phone: 1, email: 1 },
  CREATE_KEYS: { lead_id: 1, address: 1, apt: 1, city: 1, state: 1, zip: 1, lat: 1, lng: 1, org_id: 1, created_at: 1 } };   // 2.0: a door an Agent adds in the field (long-press) reaches the server

function fgEmailMap_(rosterRows) {
  var m = {};
  rosterRows.filter(faActive_).forEach(function (r) {
    String(r.emails || '').toLowerCase().split(/[|,;\s]+/).forEach(function (e) { if (/^[^@\s]+@[^@\s]+$/.test(e)) m[e] = r.rep_id; });
  });
  return m;
}
function fgRepOf_(o, emap) { var a = String((o && o.assigned_rep_email) || '').trim().toLowerCase(); return emap[a] || a; }
function fgOwns_(o, who, emap) { return !!o && (fgRepOf_(o, emap) === who.rep || o.created_by === who.rep); }
function fgComplete_(o) {
  var la = Number(o && o.lat), ln = Number(o && o.lng);
  return !!o && o.lat !== '' && o.lat != null && o.lng !== '' && o.lng != null && isFinite(la) && isFinite(ln) && !(la === 0 && ln === 0);
}
// Agent lead event → { patch } (allowed keys only) or { ignore: 'not_owner' | 'campaign' | 'no_fields' }
function fgAgentPatch_(e, curObj, who, emap) {
  var p = {}, n = 0;
  Object.keys(e.patch || {}).forEach(function (k) { if (FG.AGENT_KEYS[k]) { p[k] = e.patch[k]; n++; } });
  if (!curObj) {                                                                                         // a pin the Agent just created in the field
    Object.keys(e.patch || {}).forEach(function (k) { if (FG.CREATE_KEYS[k]) p[k] = e.patch[k]; });
    var c = String(e.campaign || '');
    if (who.campaigns.indexOf('*') < 0 && who.campaigns.indexOf(c) < 0) return { ignore: 'campaign' };
    p.assigned_rep_email = who.rep; p.campaign = c;
    return n ? { patch: p } : { ignore: 'no_fields' };
  }
  if (!fgOwns_(curObj, who, emap)) return { ignore: 'not_owner' };
  return n ? { patch: p } : { ignore: 'no_fields' };
}

// Run once from the editor after deploying 1.2.1: lists email-valued assignments with no matching Roster.emails, so the Owner can fill them in.
function fieldEmailReport() {
  var emap = fgEmailMap_(faRows_('Roster')), counts = {};
  faRows_('Leads').forEach(function (x) {
    var o; try { o = JSON.parse(x.json); } catch (e) { return; }
    var a = String(o.assigned_rep_email || '').trim().toLowerCase();
    if (a.indexOf('@') > 0) counts[a] = (counts[a] || 0) + 1;
  });
  var lines = Object.keys(counts).sort().map(function (a) { return (emap[a] ? 'mapped → ' + emap[a] : 'UNMAPPED') + '  ' + a + '  (' + counts[a] + ' leads)'; });
  Logger.log(lines.join('\n') || 'no email-assigned leads');
  return lines;
}
