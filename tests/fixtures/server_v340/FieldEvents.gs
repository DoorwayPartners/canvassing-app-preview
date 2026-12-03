// Doorway Field API 1.2.2 — FieldEvents (same Apps Script project as FieldApi.gs): Events_GPS split + monthly event archive.
// 1) gps_fix events (one per field tap) go to their own Events_GPS tab with flat columns (no json blob), so Events (lead / status history, read by the
//    Blitz Board on every sync) stays small. Events_GPS is created on first use after deploy (fieldSetup also creates it). Idempotent on event_id.
// 2) fieldArchiveEvents(): moves Events + Events_GPS rows whose server_ts is older than the 1st of the PREVIOUS month into one archive spreadsheet per
//    month (named Canvassing_Events_Archive_ + YYYY-MM, same Drive folder as Canvassing_App_DB, tabs Events / Events_GPS). Per batch: copy rows not already
//    in the archive (by event_id), re-read and verify every row matches, and only then delete that batch from the DB. A crash or the 6-min limit at any
//    step leaves at worst a duplicate-safe copy; re-running resumes. Never runs a delete without a verified copy. Trigger installer is separate and is
//    NOT installed by deploy (fieldInstallArchiveTrigger, run by hand only after the owner approves).
var FE = { GPS_TAB: 'Events_GPS', BATCH: 2000, BUDGET_MS: 270000, ARCHIVE_PREFIX: 'Canvassing_Events_Archive_', TRIGGER_FN: 'fieldArchiveEvents',
  GPS_KEYS: ['ref', 'ft', 'acc_ft', 'gps', 'fix', 'age_s'] };
// Events_GPS columns live in FA.TABS (FieldApi.gs) so fieldSetup creates the tab with the others.

function feIsGps_(e) { return !!e && e.type === 'gps_fix'; }
// idempotent setup of the Events_GPS tab (called lazily under the doPost script lock, and by fieldSetup)
function feGpsTab_() {
  var ss = faDb_(), sh = ss.getSheetByName(FE.GPS_TAB);
  if (!sh) sh = ss.insertSheet(FE.GPS_TAB);
  if (sh.getLastRow() < 1) sh.appendRow(FA.TABS[FE.GPS_TAB]);
  return sh;
}
function feIds_(sh) { var n = sh.getLastRow(); return n < 2 ? [] : sh.getRange(2, 1, n - 1, 1).getValues().map(function (r) { return String(r[0]); }); }
function feGpsIds_() { return feIds_(feGpsTab_()); }
function feWriteGps_(e, who, ts) {
  var o = { event_id: e.event_id, lead_id: e.lead_id || '', rep: who.rep, campaign: e.campaign || '', device_ts: e.device_ts || '', server_ts: ts };
  FE.GPS_KEYS.forEach(function (k) { var v = e[k]; o[k] = v === undefined || v === null ? '' : (typeof v === 'number' ? v : String(v).slice(0, 80)); });
  faWrite_(FE.GPS_TAB, 0, o);
}

// ---------- monthly archive ----------
function feCutoff_(now) { var d = new Date(now); return new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(); }   // 1st of previous month, script tz
function feMonth_(ms) { var d = new Date(ms); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); }
function feCell_(v) { return v && typeof v.getTime === 'function' ? new Date(v.getTime()).toISOString() : String(v === null || v === undefined ? '' : v); }   // Date cell == its ISO text
function feKey_(row) { return row.map(feCell_).join('\u0001'); }
function feArchiveBook_(month, meta) {
  var id = meta[month], ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    var folderId = faProps_().getProperty('FIELD_EXPORTS_FOLDER_ID');
    if (!folderId) throw new Error('FIELD_EXPORTS_FOLDER_ID missing: archive refused (never writes to My Drive root)');
    ss = SpreadsheetApp.create(FE.ARCHIVE_PREFIX + month);
    DriveApp.getFileById(ss.getId()).moveTo(DriveApp.getFolderById(folderId));
    meta[month] = ss.getId(); faMeta_('event_archives', meta);                                            // remembered before any copy
  }
  return ss;
}
function feArchiveTab_(ss, name) {
  var sh = ss.getSheetByName(name); if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() < 1) sh.appendRow(FA.TABS[name]);
  return sh;
}
// one batch of one tab: returns rows moved (0 = nothing old at the top of the tab)
function feArchiveBatch_(name, cutoff, meta, report) {
  var sh = faDb_().getSheetByName(name); if (!sh) return 0;
  var w = FA.TABS[name].length, last = sh.getLastRow(); if (last < 2) return 0;
  var tsCol = FA.TABS[name].indexOf('server_ts'), vals = sh.getRange(2, 1, Math.min(FE.BATCH, last - 1), w).getValues(), k = 0;
  while (k < vals.length) { var t = frMs_(vals[k][tsCol]); if (!(t > 0 && t < cutoff)) break; k++; }       // contiguous old prefix (rows append in server_ts order)
  if (!k) return 0;
  var batch = vals.slice(0, k), byMonth = {};
  batch.forEach(function (r) { var m = feMonth_(frMs_(r[tsCol])); (byMonth[m] = byMonth[m] || []).push(r); });
  var verified = Object.keys(byMonth).every(function (m) {
    var ash = feArchiveTab_(feArchiveBook_(m, meta), name), have = {}, rows = byMonth[m], n = ash.getLastRow();
    if (n > 1) ash.getRange(2, 1, n - 1, w).getValues().forEach(function (r) { have[feKey_(r)] = 1; });
    var add = rows.filter(function (r) { return !have[feKey_(r)]; });                                  // idempotent: rows already copied are skipped
    if (add.length) {                                                                                    // archive cells are plain text: what was copied is what is verified
      var at = ash.getLastRow() + 1, need = at + add.length - 1 - ash.getMaxRows(); if (need > 0) ash.insertRowsAfter(ash.getMaxRows(), need);
      ash.getRange(at, 1, add.length, w).setNumberFormat('@').setValues(add.map(function (r) { return r.map(feCell_); }));
    }
    var n2 = ash.getLastRow(), check = {};
    if (n2 > 1) ash.getRange(2, 1, n2 - 1, w).getValues().forEach(function (r) { check[feKey_(r)] = 1; });
    var ok = rows.every(function (r) { return check[feKey_(r)]; });                                    // verified copy: every row byte-equal in the archive
    report.push(name + ' ' + m + ': ' + (ok ? 'copied ' + add.length + ' (+' + (rows.length - add.length) + ' already archived), verified' : 'VERIFY FAILED, nothing deleted'));
    return ok;
  });
  if (!verified) return -1;
  var again = sh.getRange(2, 1, k, w).getValues();                                                       // the rows about to go are still exactly the batch
  if (feKey_([].concat.apply([], again)) !== feKey_([].concat.apply([], batch))) { report.push(name + ': rows moved under us, nothing deleted'); return -1; }
  sh.deleteRows(2, k);
  return k;
}
// Entry point (editor or the monthly trigger). Safe to run any time, any number of times.
function fieldArchiveEvents(opt) {
  opt = opt || {};
  var lock = LockService.getScriptLock(); if (!lock.tryLock(30000)) { Logger.log('busy: try again later'); return { ok: false, error: 'busy' }; }
  var t0 = Date.now(), now = opt.now || t0, cutoff = feCutoff_(now), meta = faMeta_('event_archives') || {}, report = [], moved = {}, done = true;
  try {
    [FE.GPS_TAB, 'Events'].forEach(function (name) {
      moved[name] = 0;
      while (true) {
        if (Date.now() - t0 > (opt.budget_ms || FE.BUDGET_MS)) { done = false; report.push('time budget reached: run again to continue'); return; }
        var n = feArchiveBatch_(name, cutoff, meta, report);
        if (n < 0) { done = false; return; }
        if (!n) return;
        moved[name] += n;
      }
    });
  } finally { lock.releaseLock(); }
  var res = { ok: true, cutoff: faIso_(cutoff), moved: moved, done: done, archives: meta, report: report };
  Logger.log(JSON.stringify(res));
  return res;
}
// Installs ONE monthly trigger (2nd of the month, ~3 AM script tz). Not run by deploy; run by hand only after approval. Idempotent.
function fieldInstallArchiveTrigger() {
  var have = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === FE.TRIGGER_FN; });
  if (have.length) { Logger.log('archive trigger already installed'); return 'exists'; }
  ScriptApp.newTrigger(FE.TRIGGER_FN).timeBased().onMonthDay(2).atHour(3).create();
  Logger.log('installed monthly ' + FE.TRIGGER_FN + ' trigger'); return 'installed';
}
function fieldRemoveArchiveTrigger() {
  var n = 0; ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === FE.TRIGGER_FN) { ScriptApp.deleteTrigger(t); n++; } });
  return n;
}
