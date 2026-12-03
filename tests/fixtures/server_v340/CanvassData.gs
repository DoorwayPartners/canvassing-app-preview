// Canvassing App API 2.0 — CanvassData (same Apps Script project as FieldApi.gs): leaderboard (today + week), read-only live data API, API keys,
// webhook queue. Reads never take the sync lock, so an outside system polling the API never blocks reps' syncs. 0 AI calls. No secrets in source.
// GET /exec?r=health                                   → { ok, app, version }
// GET /exec?r=doors|events|stats_by_pack|stats_by_rep&key=<api key>&since=&from=&to=&pack=&rep=&status=&limit=&cursor=
// Keys: the Owner creates one in the app (Team › Connect); the phone sends only sha256(key) in an api_key event, the server stores that hash.
var CD = { PAGE: 500, PAGE_MAX: 1000, HOOK_TRIES: 5, HOOK_BATCH: 50, HOOK_FN: 'cdFlushWebhooks' };

function cdStr_(v) { return v instanceof Date ? v.toISOString() : String(v == null ? '' : v); }
function cdParse_(s) { try { return JSON.parse(s); } catch (e) { return null; } }
function cdKnock_(to) { return !!FA.KNOCK[to]; }

// ---------- leaderboard: per rep doors (one per door per day), contacts, sales; field taps only (bulk + undone taps don't count) ----------
function cdRepStats_(rows, fresh, fromMs) {
  var undone = {}, by = {}, seen = {};
  var list = [];
  rows.forEach(function (x) {
    if (x.type !== 'status' && x.type !== 'undo') return;
    var e = cdParse_(x.json); if (!e) return; e.rep = x.rep; list.push(e);
  });
  fresh.forEach(function (e) { list.push(e); });
  list.forEach(function (e) { if (e.undo_of) undone[e.undo_of] = 1; });
  list.forEach(function (e) {
    if (e.type === 'undo' || e.undo_of || undone[e.event_id] || e.source === 'bulk' || !cdKnock_(e.to)) return;
    var ms = Date.parse(e.device_ts || ''); if (!(ms >= fromMs)) return;
    var day = new Date(ms).toISOString().slice(0, 10), k = e.rep + '|' + e.lead_id + '|' + day;
    var o = by[e.rep] = by[e.rep] || { rep: e.rep, doors: 0, contacts: 0, sales: 0 };
    if (!seen[k]) { seen[k] = 1; o.doors++; }
    if (FA.CONTACT[e.to] && !seen[k + '|c']) { seen[k + '|c'] = 1; o.contacts++; }
    if (e.to === 'SOLD' && !seen[k + '|s']) { seen[k + '|s'] = 1; o.sales++; }
  });
  return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.sales - a.sales || b.doors - a.doors; });
}
function cdLeaderboard_(rows, fresh, dayStart, weekStart, now) {
  var d = Date.parse(dayStart || ''), w = Date.parse(weekStart || '');
  if (!(d > now - 36 * 36e5 && d <= now)) d = now - 24 * 36e5;
  if (!(w > now - 8 * 864e5 && w <= now)) w = now - 7 * 864e5;
  var fr = fresh || [];
  return { today: cdRepStats_(rows, fr, d), week: cdRepStats_(rows, fr, w), at: faIso_(now) };
}

// ---------- owner events: api_key (hash only), api_key_revoke, webhook (url + signing secret) ----------
function cdOwnerEvent_(e, who, ts) {
  if (e.type === 'api_key') {
    if (!/^[0-9a-f]{64}$/.test(e.h || '')) return false;
    faWrite_('ApiKeys', 0, { key_hash: e.h, label: String(e.label || 'API key').slice(0, 40), created_by: who.rep, created_at: ts, revoked_at: '', last_used_at: '' }); return true;
  }
  if (e.type === 'api_key_revoke') {
    faRows_('ApiKeys').forEach(function (k) { if (k.key_hash === e.h && !k.revoked_at) { k.revoked_at = ts; faWrite_('ApiKeys', k._row, k); } }); return true;
  }
  if (e.type === 'webhook') {
    var url = String(e.url || '');
    if (url && !/^https:\/\/[^\s]+$/.test(url)) return false;
    faMeta_('webhook', { url: url, secret: String(e.secret || '').slice(0, 80), on: !!url && e.on !== false, set_by: who.rep, set_at: ts }); return true;
  }
  return false;
}

// ---------- webhook queue: written inside the sync (one row per status), sent later by a 1-minute trigger (never inside a rep's sync) ----------
function cdQueueHook_(e, who, ts) {
  var hook = faMeta_('webhook'); if (!hook || !hook.on || !hook.url) return;
  faWrite_('Webhook_Queue', 0, { event_id: e.event_id, server_ts: ts, json: JSON.stringify({ type: 'disposition', event_id: e.event_id, lead_id: e.lead_id, rep_id: who.rep,
    from: e.from || '', to: e.to || '', source: e.source || '', device_ts: e.device_ts || '', server_ts: ts }), tries: 0, sent_at: '', last_error: '' });
}
function cdSign_(secret, body) {
  return Utilities.computeHmacSha256Signature(body, secret).map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}
function cdFlushWebhooks() {                                                       // run by the trigger (cdInstallWebhookTrigger), or by hand
  var hook = faMeta_('webhook'); if (!hook || !hook.on || !hook.url) return { ok: true, sent: 0 };
  var lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) return { ok: false, error: 'busy' };
  try {
    var due = faRows_('Webhook_Queue').filter(function (q) { return !q.sent_at && Number(q.tries) < CD.HOOK_TRIES; }).slice(0, CD.HOOK_BATCH), sent = 0;
    due.forEach(function (q) {
      var body = cdStr_(q.json), code = 0, err = '';
      try { var res = UrlFetchApp.fetch(hook.url, { method: 'post', contentType: 'application/json', payload: body, muteHttpExceptions: true,
        headers: { 'X-Canvass-Signature': cdSign_(hook.secret || '', body) } }); code = res.getResponseCode(); } catch (x) { err = String(x).slice(0, 200); }
      q.tries = Number(q.tries) + 1; if (code >= 200 && code < 300) { q.sent_at = faIso_(Date.now()); sent++; } else q.last_error = err || ('http ' + code);
      faWrite_('Webhook_Queue', q._row, q);
    });
    return { ok: true, sent: sent, tried: due.length };
  } finally { lock.releaseLock(); }
}
function cdInstallWebhookTrigger() { cdRemoveWebhookTrigger(); ScriptApp.newTrigger(CD.HOOK_FN).timeBased().everyMinutes(1).create(); return 'installed'; }   // NOT run by deploy
function cdRemoveWebhookTrigger() { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === CD.HOOK_FN) ScriptApp.deleteTrigger(t); }); return 'removed'; }

// ---------- read-only live data API ----------
function cdKeyOk_(key, now) {
  if (!key || typeof key !== 'string' || key.length < 24) return null;
  var h = faSha_(key), k = faRows_('ApiKeys').filter(function (x) { return x.key_hash === h && !x.revoked_at; })[0];
  if (!k) return null;
  if (!k.last_used_at || now - Date.parse(cdStr_(k.last_used_at)) > 36e5) { k.last_used_at = faIso_(now); faWrite_('ApiKeys', k._row, k); }   // at most one write an hour
  return k;
}
function cdLeads_() { var m = {}; faRows_('Leads').forEach(function (x) { var o = cdParse_(x.json); if (o && !o._deleted) m[x.lead_id] = o; }); return m; }
function cdPage_(list, p) {
  var limit = Math.max(1, Math.min(CD.PAGE_MAX, Number(p.limit) || CD.PAGE)), start = Math.max(0, Number(p.cursor) || 0), data = list.slice(start, start + limit);
  return { data: data, next_cursor: start + limit < list.length ? String(start + limit) : null, total: list.length };
}
function cdDoor_(o) {
  return { lead_id: o.lead_id, pack_id: o.pack_id || '', luid: o.luid || '', address: o.address || '', apt: o.apt || '', city: o.city || '', state: o.state || '', zip: o.zip || '',
    lat: Number(o.lat), lng: Number(o.lng), status: o.status_code || 'NEW', rep_id: o.assigned_rep_email || '', last_knock_at: o.last_knock_at || '', updated_at: o.updated_at || '' };
}
function cdEvents_(p, leads) {
  var since = String(p.since || ''), out = [], rows = faRows_('Events'), undone = {};
  rows.forEach(function (x) { if (x.type === 'undo') { var u = cdParse_(x.json); if (u && u.undo_of) undone[u.undo_of] = 1; } });
  rows.forEach(function (x) {
    if (x.type !== 'status' || cdStr_(x.server_ts) <= since) return;
    var e = cdParse_(x.json) || {}, l = leads[x.lead_id] || {};
    if (p.rep && x.rep !== p.rep) return; if (p.pack && l.pack_id !== p.pack) return; if (p.status && e.to !== p.status) return;
    out.push({ event_id: x.event_id, server_ts: cdStr_(x.server_ts), device_ts: cdStr_(x.device_ts), rep_id: x.rep, lead_id: x.lead_id, pack_id: l.pack_id || '', luid: l.luid || '',
      from: e.from || '', to: e.to || '', source: e.source || '', undone: !!undone[x.event_id], lat: Number(l.lat), lng: Number(l.lng), address: l.address || '' });
  });
  return out.sort(function (a, b) { return a.server_ts < b.server_ts ? -1 : a.server_ts > b.server_ts ? 1 : 0; });
}
function cdGet_(p, now) {
  var r = String(p.r || 'health');
  if (r === 'health') return { ok: true, app: 'Canvassing App API', version: FIELD_API_VERSION };
  if (!cdKeyOk_(p.key, now)) return { ok: false, error: 'auth' };
  var leads = cdLeads_(), asOf = faIso_(now), res;
  if (r === 'doors') {
    var since = String(p.since || ''), list = Object.keys(leads).map(function (id) { return leads[id]; })
      .filter(function (o) { return (!since || String(o.updated_at || '') > since) && (!p.pack || o.pack_id === p.pack) && (!p.status || o.status_code === p.status) && (!p.rep || o.assigned_rep_email === p.rep); })
      .sort(function (a, b) { return String(a.updated_at) < String(b.updated_at) ? -1 : 1; }).map(cdDoor_);
    res = cdPage_(list, p);
  } else if (r === 'events') res = cdPage_(cdEvents_(p, leads), p);
  else if (r === 'stats_by_pack' || r === 'stats_by_rep') {
    var from = String(p.from || ''), to = String(p.to || '~'), by = {}, byPack = r === 'stats_by_pack';
    if (byPack) Object.keys(leads).forEach(function (id) { var pk = leads[id].pack_id || '(none)'; (by[pk] = by[pk] || { pack_id: pk, doors: 0, knocked: 0, contacts: 0, sales: 0, last_knock_at: '' }).doors++; });
    var counted = {};
    cdEvents_({}, leads).forEach(function (e) {
      if (e.server_ts < from || e.server_ts > to || e.source === 'bulk' || e.undone || !cdKnock_(e.to)) return;
      var key = byPack ? (e.pack_id || '(none)') : e.rep_id, o = by[key] = by[key] || (byPack ? { pack_id: key, doors: 0, knocked: 0, contacts: 0, sales: 0, last_knock_at: '' } : { rep_id: key, doors: 0, contacts: 0, sales: 0, last_knock_at: '' });
      var dk = key + '|' + e.lead_id; if (!counted[dk]) { counted[dk] = 1; if (byPack) o.knocked++; else o.doors++; }
      if (FA.CONTACT[e.to]) o.contacts++; if (e.to === 'SOLD') o.sales++; if (e.server_ts > o.last_knock_at) o.last_knock_at = e.server_ts;
    });
    res = { data: Object.keys(by).sort().map(function (k) { return by[k]; }), next_cursor: null, total: Object.keys(by).length };
  } else return { ok: false, error: 'unknown_route' };
  return { ok: true, as_of: asOf, data: res.data, next_cursor: res.next_cursor, total: res.total };
}

// ---------- Export › Activity from the app (session, not API key): managers see every rep, an Agent only their own taps ----------
function cdSessionEvents_(b, now) {
  var who = faAuth_(b.session, now); if (!who) return { ok: false, error: 'auth' };
  var p = { since: b.since || '', pack: b.pack || '', status: b.status || '', rep: who.role === 'Agent' ? who.rep : (b.rep || '') };
  var list = cdEvents_(p, cdLeads_()).filter(function (e) { return (!b.from || e.device_ts >= b.from) && (!b.to || e.device_ts <= b.to); });
  var pg = cdPage_(list, { limit: b.limit || CD.PAGE_MAX, cursor: b.cursor });
  return { ok: true, data: pg.data, next_cursor: pg.next_cursor, total: pg.total };
}
