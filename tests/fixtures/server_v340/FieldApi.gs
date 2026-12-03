/**
 * FieldApi.gs — Canvassing App Sync API (standalone Apps Script web app). Forked from Doorway Field API 1.2.2 (Nov 2026).
 * 2.0.0-preview: brand-neutral owner (Script Property OWNER_ID / OWNER_NAME), lead upserts from CSV import, leaderboard (today + week),
 *   read-only live data API on GET (CanvassData.gs), API keys + webhook queue (owner events).
 * Contract: FIELD_ARCHITECTURE_SNAPSHOT.md §7b. Deploy: Execute as = Me (owner) · Who has access = Anyone. Phones are anonymous on the web;
 * every call is authorized HERE: invite token hash, Rep ID + PIN hash, or a session token (SHA-256 stored, 30 days).
 * Script Properties: FIELD_EXPORTS_FOLDER_ID (folder for the DB sheet) · DB_NAME (default Canvassing_App_DB) · FIELD_DB_SHEET_ID (written by fieldSetup) ·
 *                    FIELD_OWNER_PIN (one-time: fieldSetup hashes it into the Owner row, then deletes it).
 * 0 AI calls. No secrets, IDs or emails in source.
 */
var FIELD_API_VERSION = '2.0.0-preview';   // 1.1 rolling sessions + Agent pull isolation · 1.2 Blitz Board · 1.2.1 FieldGuard · 1.2.2 JSON busy + board pre-filter + Events_GPS + archive + 6-digit PINs + merge-safe roster
var FA = {
  OWNER_ID: String(PropertiesService.getScriptProperties().getProperty('OWNER_ID') || 'owner').toLowerCase(), SESSION_DAYS: 30, PIN_TRIES: 5, PIN_WINDOW_S: 900, INVITE_DAYS_MAX: 14, MAX_EVENTS: 500, MAX_LEADS_OUT: 3000,
  KNOCK: { NH1: 1, NH2: 1, NH3: 1, GB: 1, P_GB: 1, SOLD: 1, NI: 1, APPT: 1, CELL: 1, NQ: 1 }, CONTACT: { GB: 1, P_GB: 1, SOLD: 1, NI: 1, APPT: 1, NQ: 1 }, STREAK_GAP_MS: 20 * 6e4,
  OWNER_TYPES: { roster: 1, campaigns: 1, invite: 1, api_key: 1, api_key_revoke: 1, webhook: 1 }, MANAGER_TYPES: { assign: 1, delete: 1 },
  TABS: {
    Roster: ['rep_id', 'name', 'role', 'team', 'campaigns', 'color', 'pin_hash', 'active', 'updated_at', 'emails', 'rev', 'pin_at'],   // emails (1.2.1): never sent to phones · rev + pin_at (1.2.2): merge-safe roster
    Invites: ['token_hash', 'rep_id', 'name', 'role', 'team', 'campaigns', 'color', 'pin_hash', 'exp', 'created_by', 'created_at', 'used_at'],
    Sessions: ['session_hash', 'rep_id', 'exp', 'created_at'],
    Events: ['event_id', 'type', 'lead_id', 'rep', 'campaign', 'device_ts', 'server_ts', 'json'],
    Events_GPS: ['event_id', 'ref', 'lead_id', 'rep', 'campaign', 'device_ts', 'server_ts', 'ft', 'acc_ft', 'gps', 'fix', 'age_s'],   // 1.2.2: gps_fix events (FieldEvents.gs)
    Leads: ['lead_id', 'campaign', 'updated_at', 'json'],
    Meta: ['key', 'json'],
    ApiKeys: ['key_hash', 'label', 'created_by', 'created_at', 'revoked_at', 'last_used_at'],   // 2.0: read-only live data API (CanvassData.gs)
    Webhook_Queue: ['event_id', 'server_ts', 'json', 'tries', 'sent_at', 'last_error']
  }
};

// ---------- storage helpers (one spreadsheet, one tab per table, header row 1) ----------
function faProps_() { return PropertiesService.getScriptProperties(); }
function faDb_() { var id = faProps_().getProperty('FIELD_DB_SHEET_ID'); if (!id) throw new Error('run fieldSetup first'); return SpreadsheetApp.openById(id); }
function faTab_(name) { var sh = faDb_().getSheetByName(name); if (!sh) throw new Error('missing tab ' + name + ': run fieldSetup'); return sh; }
function faRows_(name) {
  var sh = faTab_(name), n = sh.getLastRow(), h = FA.TABS[name];
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, h.length).getValues().map(function (v, i) { var o = { _row: i + 2 }; h.forEach(function (k, j) { o[k] = v[j]; }); return o; });
}
function faWrite_(name, row, obj) {
  var h = FA.TABS[name], vals = h.map(function (k) { return obj[k] === undefined || obj[k] === null ? '' : obj[k]; }), sh = faTab_(name);
  if (row) sh.getRange(row, 1, 1, h.length).setValues([vals]); else sh.appendRow(vals);
}
function faActive_(r) { return !(r.active === false || String(r.active).toUpperCase() === 'FALSE'); }
function faSplit_(s) { return String(s || '').split('|').filter(function (x) { return x !== ''; }); }
function faIso_(ms) { return new Date(ms).toISOString(); }
function faSha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}
// Identical to the client's DF.hash (FNV-1a x2, 16 hex). PIN hash = faPinHash_(repId + ':' + pin). The server never sees a PIN except FIELD_OWNER_PIN once.
function faPinHash_(s) {
  var h1 = 0x811c9dc5, h2 = 0x01000193, i, c; s = String(s);
  for (i = 0; i < s.length; i++) { c = s.charCodeAt(i); h1 ^= c; h1 = Math.imul(h1, 16777619) >>> 0; h2 ^= c + i; h2 = Math.imul(h2, 2246822519) >>> 0; }
  return ('0000000' + h1.toString(16)).slice(-8) + ('0000000' + h2.toString(16)).slice(-8);
}
function faJson_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// ---------- entry points ----------
function doGet(e) { return faJson_(cdGet_((e && e.parameter) || {}, Date.now())); }   // 2.0: health + read-only data API (CanvassData.gs)
function doPost(e) {
  var body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) { return faJson_({ ok: false, error: 'bad_json' }); }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return faJson_({ ok: false, error: 'busy', retry_ms: 5000 });   // audit: JSON instead of Google's HTML error page
  try { return faJson_(faRoute_(body, Date.now())); }
  catch (err) { return faJson_({ ok: false, error: 'server', detail: String((err && err.message) || err).slice(0, 200) }); }
  finally { lock.releaseLock(); }
}
function faRoute_(b, now) {
  if (b.action === 'redeem_invite') return faRedeem_(b, now);
  if (b.action === 'pin_login') return faPinLogin_(b, now);
  if (b.action === 'events') return cdSessionEvents_(b, now);                                       // 2.0: Export › Activity (session-checked)
  return faSync_(b, now);
}

// ---------- identity ----------
function faProfile_(r, withPin) {
  var c = faSplit_(r.campaigns), p = { id: r.rep_id, name: r.name, role: r.role, team: r.team, campaigns: c, color: r.color, repId: r.rep_id, campaignAccess: c,
    updated_at: frMs_(r.updated_at) ? faIso_(frMs_(r.updated_at)) : '', rev: frRev_(r.rev) };                                  // 1.2.2: row stamps for merge-safe roster edits
  if (withPin) { p.pin = r.pin_hash || ''; p.pinHash = r.pin_hash || ''; }
  return p;
}
function faSession_(repId, now) {
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''), exp = now + FA.SESSION_DAYS * 864e5;
  faWrite_('Sessions', 0, { session_hash: faSha_(token), rep_id: repId, exp: exp, created_at: faIso_(now) });
  return { session: token, session_exp: exp };
}
function faAuth_(token, now) {
  if (!token || typeof token !== 'string') return null;
  var h = faSha_(token), s = faRows_('Sessions').filter(function (x) { return x.session_hash === h && Number(x.exp) > now; })[0];
  if (!s) return null;
  var r = faRows_('Roster').filter(function (x) { return x.rep_id === s.rep_id && faActive_(x); })[0];   // role = current roster role (deactivate = revoke)
  if (!r) return null;
  var full = now + FA.SESSION_DAYS * 864e5;                                                          // rolling: renewed on use (one write per day at most)
  if (full - Number(s.exp) > 864e5) { s.exp = full; faWrite_('Sessions', s._row, s); }
  return { rep: r.rep_id, role: r.role, campaigns: faSplit_(r.campaigns), exp: Number(s.exp) };
}
// redeem_invite: single-use, unexpired, never Owner. One answer for every failure (no oracle). Canonical profile = the authorized roster row.
function faRedeem_(b, now) {
  var h = String(b.token_hash || '');
  if (!/^[0-9a-f]{64}$/.test(h)) return { ok: false, error: 'invalid' };
  var inv = faRows_('Invites').filter(function (x) { return x.token_hash === h; })[0];
  if (!inv || inv.used_at || Number(inv.exp) < now || inv.role === 'Owner') return { ok: false, error: 'invalid' };
  inv.used_at = faIso_(now); faWrite_('Invites', inv._row, inv);
  var r = faRows_('Roster').filter(function (x) { return x.rep_id === inv.rep_id; })[0];
  if (!r) {
    r = { rep_id: inv.rep_id, name: inv.name, role: inv.role === 'Manager' ? 'Manager' : 'Agent', team: inv.team, campaigns: inv.campaigns, color: inv.color, pin_hash: inv.pin_hash, active: true, updated_at: faIso_(now), rev: 1, pin_at: inv.pin_hash ? faIso_(now) : '' };
    faWrite_('Roster', 0, r);
  }
  if (!faActive_(r) || r.role === 'Owner') return { ok: false, error: 'invalid' };
  var s = faSession_(r.rep_id, now);
  return { ok: true, rep: faProfile_(r, true), session: s.session, session_exp: s.session_exp };
}
// pin_login: Rep ID + PIN hash, 5 tries per rep per 15 min (CacheService).
function faPinLogin_(b, now) {
  var id = String(b.rep_id || '').toLowerCase(), ph = String(b.pin_hash || ''), cache = CacheService.getScriptCache(), key = 'pin:' + id;
  if (!/^[a-z0-9-]{1,40}$/.test(id) || !/^[0-9a-f]{16}$/.test(ph)) return { ok: false, error: 'bad_pin' };
  var tries = Number(cache.get(key) || 0);
  if (tries >= FA.PIN_TRIES) return { ok: false, error: 'locked' };
  var r = faRows_('Roster').filter(function (x) { return x.rep_id === id && faActive_(x); })[0];
  if (!r || !r.pin_hash || String(r.pin_hash) !== ph) { cache.put(key, String(tries + 1), FA.PIN_WINDOW_S); return { ok: false, error: 'bad_pin' }; }
  cache.remove(key);
  var s = faSession_(r.rep_id, now);
  return { ok: true, rep: faProfile_(r, true), session: s.session, session_exp: s.session_exp };
}

// ---------- sync (session required) ----------
// faApplyRoster_ (merge-safe, 1.2.2) lives in FieldRoster.gs
function faMeta_(key, val) {
  var row = faRows_('Meta').filter(function (x) { return x.key === key; })[0];
  if (val === undefined) { try { return row ? JSON.parse(row.json) : null; } catch (e) { return null; } }
  faWrite_('Meta', row ? row._row : 0, { key: key, json: JSON.stringify(val) });
}
function faSync_(b, now) {
  var who = faAuth_(b.session, now);
  if (!who) return { ok: false, error: 'auth' };
  var seen = {}, accepted = [], rejected = [], ts = faIso_(now), leadRows = null, dirty = {}, evRows = faRows_('Events'), fresh = [], gone = [], ignored = [], emap = null;
  var em = function () { return emap || (emap = fgEmailMap_(faRows_('Roster'))); };
  evRows.forEach(function (x) { seen[x.event_id] = 1; });
  var inEvents = Array.isArray(b.events) ? b.events : [], ros = { conflicts: [], pin_rejected: [] };
  if (inEvents.some(feIsGps_)) feGpsIds_().forEach(function (id) { seen[id] = 1; });                     // 1.2.2: gps_fix lives in Events_GPS (tab created on first use)
  var leads = function () { if (!leadRows) { leadRows = {}; faRows_('Leads').forEach(function (x) { leadRows[x.lead_id] = x; }); } return leadRows; };
  inEvents.slice(0, FA.MAX_EVENTS).forEach(function (e) {
    if (!e || !e.event_id || typeof e.event_id !== 'string') return;
    if (seen[e.event_id]) { accepted.push(e.event_id); return; }                                       // idempotent on event_id
    var mgr = who.role === 'Owner' || who.role === 'Manager';
    if ((FA.OWNER_TYPES[e.type] && who.role !== 'Owner') || (FA.MANAGER_TYPES[e.type] && !mgr)) { rejected.push(e.event_id); return; }
    if (e.type === 'roster') { var rr = faApplyRoster_(e.roster, now); ros.conflicts = ros.conflicts.concat(rr.conflicts); ros.pin_rejected = ros.pin_rejected.concat(rr.pin_rejected); }
    else if (cdOwnerEvent_(e, who, ts)) { /* api_key / api_key_revoke / webhook (CanvassData.gs) */ }
    else if (e.type === 'campaigns' && Array.isArray(e.campaigns)) faMeta_('campaigns', e.campaigns.map(String).slice(0, 50));
    else if (e.type === 'invite') {
      if (!/^[0-9a-f]{64}$/.test(e.h || '') || e.role === 'Owner' || !(Number(e.exp) > now) || Number(e.exp) > now + FA.INVITE_DAYS_MAX * 864e5) { rejected.push(e.event_id); return; }
      var irep = String(e.rep || '').toLowerCase(), ipin = /^[0-9a-f]{16}$/.test(e.pin || '') ? e.pin : '';
      if (ipin && !frPinOk_(irep, ipin, e.pin_digits)) { ipin = ''; ros.pin_rejected.push(irep); }            // 1.2.2: an invite PIN must be 6 digits, else the rep sets one
      faWrite_('Invites', 0, { token_hash: e.h, rep_id: irep, name: String(e.name || '').slice(0, 40), role: e.role === 'Manager' ? 'Manager' : 'Agent', team: e.team || '',
        campaigns: (Array.isArray(e.campaigns) ? e.campaigns : []).map(String).join('|'), color: e.color || '', pin_hash: ipin, exp: Number(e.exp), created_by: who.rep, created_at: ts, used_at: '' });
    } else if (e.type === 'pin_set') {                                                                  // a rep can only set their OWN PIN; 1.2.2: 6 digits
      if (!frPinSet_(e, who, ts)) { rejected.push(e.event_id); ros.pin_rejected.push(who.rep); return; }
    } else if (feIsGps_(e)) {                                                                            // 1.2.2: flat row in Events_GPS, nothing in Events
      feWriteGps_(e, who, ts); seen[e.event_id] = 1; accepted.push(e.event_id); return;
    } else if (e.lead_id && e.patch && typeof e.patch === 'object') {
      var L = leads(), cur = L[e.lead_id], obj = {}, patch = e.patch;
      try { obj = cur ? JSON.parse(cur.json) : { lead_id: e.lead_id }; } catch (x) { obj = { lead_id: e.lead_id }; }
      if (who.role === 'Agent') {                                                                      // 1.2.1: own leads + disposition / contact fields only
        var g = fgAgentPatch_(e, cur ? obj : null, who, em()); patch = g.patch || null;
        if (g.ignore) { ignored.push(e.event_id); if (g.ignore === 'not_owner') gone.push(e.lead_id); }
      }
      if (patch) {
        var cb = obj.created_by;
        Object.keys(patch).forEach(function (k) { obj[k] = patch[k]; }); obj.updated_at = ts;
        if (e.type === 'status' && FA.KNOCK[patch.status_code] && e.source !== 'bulk') obj.last_knock_at = e.device_ts || ts;   // 2.0: live data API
        obj.created_by = cur ? cb : who.rep;                                                           // first writer of a lead = its creator (never patchable)
        L[e.lead_id] = { _row: cur ? cur._row : 0, lead_id: e.lead_id, campaign: obj.campaign || '', updated_at: ts, json: JSON.stringify(obj) }; dirty[e.lead_id] = 1;
      }
    }
    faWrite_('Events', 0, { event_id: e.event_id, type: String(e.type || ''), lead_id: e.lead_id || '', rep: who.rep, campaign: e.campaign || '', device_ts: e.device_ts || '', server_ts: ts, json: JSON.stringify(e).slice(0, 45000) });
    seen[e.event_id] = 1; accepted.push(e.event_id); if (e.type === 'status' || e.type === 'undo') fresh.push({ event_id: e.event_id, lead_id: e.lead_id, type: e.type, undo_of: e.undo_of, rep: who.rep, device_ts: e.device_ts, to: e.type === 'status' ? e.to : '', source: e.source });
    if (e.type === 'status') cdQueueHook_(e, who, ts);
  });
  Object.keys(dirty).forEach(function (id) { var x = leadRows[id]; faWrite_('Leads', x._row, x); });
  // pull: Owner / Manager = full campaign visibility; Agent = only leads assigned to them or created by them. Leads reassigned away since the last
  // pull come back as ids only (gone) so the phone drops its copy.
  var agent = who.role === 'Agent', all = !agent || who.campaigns.indexOf('*') >= 0, since = String(b.since || ''), out = [];
  faRows_('Leads').forEach(function (x) {
    if (!(String(x.updated_at) > since) || !(all || who.campaigns.indexOf(String(x.campaign)) >= 0)) return;
    var o; try { o = JSON.parse(x.json); } catch (err) { return; }
    if (agent && !fgOwns_(o, who, em())) { if (since) gone.push(x.lead_id); return; }
    if (!fgComplete_(o)) return;                                                                       // partial rows (no coordinates) never overwrite a phone's pin
    var a = String(o.assigned_rep_email || '').trim().toLowerCase(); if (em()[a]) o.assigned_rep_email = em()[a];   // legacy email → rep id (rings + Agent view)
    if (out.length < FA.MAX_LEADS_OUT) out.push(o);
  });
  var roster = faRows_('Roster').filter(faActive_).map(function (r) { return faProfile_(r, false); });   // names for the UI; PIN hashes never leave
  return { ok: true, accepted: accepted, rejected: rejected, leads: out, gone: agent ? gone : undefined, ignored: ignored.length ? ignored : undefined, board: faBoard_(evRows, fresh, b.day_start, now), lb: cdLeaderboard_(evRows, fresh, b.day_start, b.week_start, now), roster: roster, campaigns: faMeta_('campaigns') || undefined, session_exp: who.exp, server_ts: ts,
    roster_conflicts: ros.conflicts.length ? ros.conflicts : undefined, pin_rejected: ros.pin_rejected.length ? ros.pin_rejected : undefined };
}

// ---------- one-time setup (run from the Apps Script editor) ----------
function fieldSetup() {
  var p = faProps_(), id = p.getProperty('FIELD_DB_SHEET_ID'), report = [], ss;
  if (id) ss = SpreadsheetApp.openById(id);
  else {
    var folderId = p.getProperty('FIELD_EXPORTS_FOLDER_ID');
    if (!folderId) throw new Error('Set Script Property FIELD_EXPORTS_FOLDER_ID (folder that will hold the DB sheet), then run fieldSetup again');
    ss = SpreadsheetApp.create(p.getProperty('DB_NAME') || 'Canvassing_App_DB');
    DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(folderId));                          // never left in My Drive root
    p.setProperty('FIELD_DB_SHEET_ID', ss.getId()); report.push('created DB sheet');
  }
  Object.keys(FA.TABS).forEach(function (t) {
    var sh = ss.getSheetByName(t), want = FA.TABS[t]; if (!sh) { sh = ss.insertSheet(t); report.push('tab ' + t); }
    if (sh.getLastRow() < 1) { sh.appendRow(want); return; }
    var have = sh.getRange(1, 1, 1, want.length).getValues()[0];                                       // add missing trailing headers (1.2.1: Roster.emails)
    if (have.some(function (v) { return v === ''; }) && have.every(function (v, i) { return v === '' || v === want[i]; })) { sh.getRange(1, 1, 1, want.length).setValues([want]); report.push('header ' + t); }
  });
  var pin = p.getProperty('FIELD_OWNER_PIN');
  if (pin) {
    if (!/^\d{4,8}$/.test(pin)) throw new Error('FIELD_OWNER_PIN must be 4-8 digits');
    var o = faRows_('Roster').filter(function (x) { return x.rep_id === FA.OWNER_ID; })[0] || { rep_id: FA.OWNER_ID, name: p.getProperty('OWNER_NAME') || 'Owner', role: 'Owner', team: 'Leadership', campaigns: '*', color: '#2f80ed' };
    o.pin_hash = faPinHash_(FA.OWNER_ID + ':' + pin); o.active = true; o.updated_at = o.pin_at = faIso_(Date.now()); o.rev = frRev_(o.rev) + 1;
    faWrite_('Roster', o._row || 0, o); p.deleteProperty('FIELD_OWNER_PIN'); report.push('Owner PIN hashed into Roster; FIELD_OWNER_PIN deleted');
  }
  Logger.log(report.join('\n') || 'already set up');
  return report;
}
