// Canvassing App 2.1 — FieldSync (same Apps Script project as FieldApi.gs): the two halves of a sync.
//  fsPush_  WRITE phase, runs under the script lock: dedupe, apply events to leads, queue everything, commit once (FieldStore.gs fsFlush_)
//  fsPull_  READ phase, lock-free: leads changed since the phone's cursor (paged), roster, Blitz Board + leaderboard from the Knocks tail
function fsPush_(b, who, now, ctx) {
  var ts = faIso_(now), inEvents = b.events.slice(0, FA.MAX_EVENTS), valid = inEvents.filter(function (e) { return e && e.event_id && typeof e.event_id === 'string'; });
  var mgr = who.role === 'Owner' || who.role === 'Manager', dirty = {}, em = function () { return ctx.em || (ctx.em = fgEmailMap_(faRows_('Roster'))); };
  fsKnocksTab_();                                                                                      // exists (and is backfilled) before this sync's rows go in
  var seen = fsSeen_('Events', faTab_('Events'), valid);
  if (valid.some(feIsGps_)) { var g = fsSeen_(FE.GPS_TAB, feGpsTab_(), valid.filter(feIsGps_)); Object.keys(g).forEach(function (id) { seen[id] = 1; }); }   // 1.2.2: gps_fix lives in Events_GPS
  var ids = [], idSet = {};                                                                            // leads this batch may touch: one read, through the cached index
  valid.forEach(function (e) { if (!seen[e.event_id] && e.lead_id && e.patch && typeof e.patch === 'object' && !idSet[e.lead_id]) { idSet[e.lead_id] = 1; ids.push(e.lead_id); } });
  var read = ids.length ? fsLeadRead_(ids) : { rows: {}, blocks: [] }, L = read.rows;
  var maxLast = 0, last = faTab_('Leads').getLastRow();
  inEvents.forEach(function (e) {
    if (!e || !e.event_id || typeof e.event_id !== 'string') return;
    if (seen[e.event_id]) { ctx.accepted.push(e.event_id); return; }                                   // idempotent on event_id
    if ((FA.OWNER_TYPES[e.type] && who.role !== 'Owner') || (FA.MANAGER_TYPES[e.type] && !mgr)) { ctx.rejected.push(e.event_id); return; }
    if (e.type === 'roster') { var rr = faApplyRoster_(e.roster, now); ctx.ros.conflicts = ctx.ros.conflicts.concat(rr.conflicts); ctx.ros.pin_rejected = ctx.ros.pin_rejected.concat(rr.pin_rejected); }
    else if (cdOwnerEvent_(e, who, ts)) { /* api_key / api_key_revoke / webhook (CanvassData.gs) */ }
    else if (e.type === 'campaigns' && Array.isArray(e.campaigns)) faMeta_('campaigns', e.campaigns.map(String).slice(0, 50));
    else if (e.type === 'invite') {
      if (!/^[0-9a-f]{64}$/.test(e.h || '') || e.role === 'Owner' || !(Number(e.exp) > now) || Number(e.exp) > now + FA.INVITE_DAYS_MAX * 864e5) { ctx.rejected.push(e.event_id); return; }
      var irep = String(e.rep || '').toLowerCase(), ipin = /^[0-9a-f]{16}$/.test(e.pin || '') ? e.pin : '';
      if (ipin && !frPinOk_(irep, ipin, e.pin_digits)) { ipin = ''; ctx.ros.pin_rejected.push(irep); }   // 1.2.2: an invite PIN must be 6 digits, else the rep sets one
      faWrite_('Invites', 0, { token_hash: e.h, rep_id: irep, name: String(e.name || '').slice(0, 40), role: e.role === 'Manager' ? 'Manager' : 'Agent', team: e.team || '',
        campaigns: (Array.isArray(e.campaigns) ? e.campaigns : []).map(String).join('|'), color: e.color || '', pin_hash: ipin, exp: Number(e.exp), created_by: who.rep, created_at: ts, used_at: '' });
    } else if (e.type === 'pin_set') {                                                                  // a rep can only set their OWN PIN; 1.2.2: 6 digits
      if (!frPinSet_(e, who, ts)) { ctx.rejected.push(e.event_id); ctx.ros.pin_rejected.push(who.rep); return; }
    } else if (feIsGps_(e)) {                                                                            // 1.2.2: flat row in Events_GPS, nothing in Events
      feWriteGps_(e, who, ts); seen[e.event_id] = 1; ctx.accepted.push(e.event_id); return;
    } else if (e.lead_id && e.patch && typeof e.patch === 'object') {
      var cur = L[e.lead_id], obj = {}, patch = e.patch;
      try { obj = cur ? JSON.parse(cur.json) : { lead_id: e.lead_id }; } catch (x) { obj = { lead_id: e.lead_id }; }
      if (who.role === 'Agent') {                                                                      // 1.2.1: own leads + disposition / contact fields only
        var gd = fgAgentPatch_(e, cur ? obj : null, who, em()); patch = gd.patch || null;
        if (gd.ignore) { ctx.ignored.push(e.event_id); if (gd.ignore === 'not_owner') ctx.gone.push(e.lead_id); }
      }
      if (patch) {
        var cb = obj.created_by;
        Object.keys(patch).forEach(function (k) { obj[k] = patch[k]; }); obj.updated_at = ts;
        if (e.type === 'status' && FA.KNOCK[patch.status_code] && e.source !== 'bulk') obj.last_knock_at = e.device_ts || ts;   // 2.0: live data API
        obj.created_by = cur ? cb : who.rep;                                                           // first writer of a lead = its creator (never patchable)
        L[e.lead_id] = { _row: cur ? cur._row : 0, lead_id: e.lead_id, campaign: obj.campaign || '', updated_at: ts, json: JSON.stringify(obj) }; dirty[e.lead_id] = L[e.lead_id];
      }
    }
    faWrite_('Events', 0, { event_id: e.event_id, type: String(e.type || ''), lead_id: e.lead_id || '', rep: who.rep, campaign: e.campaign || '', device_ts: e.device_ts || '', server_ts: ts, json: JSON.stringify(e).slice(0, 45000) });
    seen[e.event_id] = 1; ctx.accepted.push(e.event_id);
    if (e.type === 'status' || e.type === 'undo') fsBuffer_('Knocks', fsKnockRow_(now, e, who.rep));
    if (e.type === 'status') cdQueueHook_(e, who, ts);
  });
  var fresh = fsLeadWrite_(dirty, read), started = fsFlush_();                                         // ONE setValues per tab; Events (the idempotency record) goes last
  if (fresh.length && FS.lx) { var lx = FS.lx, from = lx.list.length; fresh.forEach(function (id, i) { var r = started.Leads + i; lx.list.push([id, r]); lx.ids[id] = r; }); lx.n = started.Leads + fresh.length - 1; fsLxSave_(from); }
  var lm = fsCache_().get('lmax'); if (lm) { try { lm = JSON.parse(lm); } catch (x) { lm = null; } }
  if (Object.keys(dirty).length) { if (lm) fsCache_().put('lmax', JSON.stringify({ n: faTab_('Leads').getLastRow(), max: ts }), FS.LMAX_TTL); }
}

function fsPull_(b, who, now, ctx) {
  var agent = who.role === 'Agent', all = !agent || who.campaigns.indexOf('*') >= 0, since = String(b.since || ''), cursor = String(b.cursor || ''), gone = ctx.gone.slice(), out = [], more = false, last = '';
  var em = function () { return ctx.em || (ctx.em = fgEmailMap_(faRows_('Roster'))); };
  // 2.1 paged pull: candidates ordered by (updated_at, lead_id); a full page returns more:true + cursor (the last key sent). The phone sends the cursor back and only
  // advances `since` once a pull ends without `more`, so no page of doors is ever skipped. Page size = FA.MAX_LEADS_OUT (Script Property PULL_PAGE overrides, for tests).
  var page = Math.max(1, Number(faProps_().getProperty('PULL_PAGE')) || FA.MAX_LEADS_OUT), cands = [], sh = faTab_('Leads'), n = sh.getLastRow(), cache = fsCache_();
  var lm = null; try { lm = JSON.parse(cache.get('lmax') || 'null'); } catch (x) { lm = null; }
  if (n >= 2 && !(since && !cursor && lm && lm.n === n && since >= lm.max)) {                         // nothing changed since the phone's cursor: one getLastRow answers
    var maxU = '';
    sh.getRange(2, 1, n - 1, 3).getValues().forEach(function (v, i) {                                  // ids, campaign, updated_at only: the json column is read for the rows we return
      var upd = cdStr_(v[2]); if (upd > maxU) maxU = upd;
      if (!(upd > since) || !(all || who.campaigns.indexOf(String(v[1])) >= 0)) return;
      var key = upd + '|' + v[0]; if (cursor && key <= cursor) return;
      cands.push({ row: i + 2, key: key });
    });
    cache.put('lmax', JSON.stringify({ n: n, max: maxU }), FS.LMAX_TTL);
  }
  cands.sort(function (a, c) { return a.key < c.key ? -1 : a.key > c.key ? 1 : 0; });
  var pos = 0;
  while (pos < cands.length && out.length < page) {
    var take = cands.slice(pos, pos + Math.max(page - out.length, 200)), blocks = fsReadBlocks_(sh, take.map(function (c) { return c.row; }), 4);
    for (var ci = 0; ci < take.length; ci++) {
      pos++; var v = fsBlockRow_(blocks, take[ci].row), lid = v[0], o; try { o = JSON.parse(v[3]); } catch (err) { continue; }
      if (agent && !fgOwns_(o, who, em())) { if (since) gone.push(lid); continue; }
      if (!fgComplete_(o)) continue;                                                                   // partial rows (no coordinates) never overwrite a phone's pin
      var a = String(o.assigned_rep_email || '').trim().toLowerCase(); if (em()[a]) o.assigned_rep_email = em()[a];   // legacy email → rep id (rings + Agent view)
      out.push(o); last = take[ci].key;
      if (out.length >= page) { more = pos < cands.length; break; }
    }
  }
  var roster = faRows_('Roster').filter(faActive_).map(function (r) { return faProfile_(r, false); });   // names for the UI; PIN hashes never leave
  var bo = {}; try { bo = fsBoards_(b, now, Array.isArray(b.want) ? b.want : undefined); } catch (err) { bo = {}; }   // board + leaderboard (Knocks tail); a phone can skip them with want
  return { ok: true, accepted: ctx.accepted, rejected: ctx.rejected, leads: out, gone: agent ? gone : undefined, ignored: ctx.ignored.length ? ctx.ignored : undefined, board: bo.board, lb: bo.lb, roster: roster,
    campaigns: faMeta_('campaigns') || undefined, session_exp: who.exp, server_ts: faIso_(now - fsOverlap_()), more: more || undefined, cursor: more ? last : undefined,
    roster_conflicts: ctx.ros.conflicts.length ? ctx.ros.conflicts : undefined, pin_rejected: ctx.ros.pin_rejected.length ? ctx.ros.pin_rejected : undefined };
}
