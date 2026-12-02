// Doorway Field API — FieldBoard (since 1.2.0, own file since 1.2.1 to keep FieldApi.gs < 230 lines). Same Apps Script project.
// ---------- Blitz Board: today's knocks / contacts / sold + knock streak (gaps <= 20 min) per rep. Aggregates only: no lead ids, addresses or customers.
function faBoard_(rows, fresh, dayStart, now) {
  var d = Date.parse(dayStart || ''), by = {};
  if (!(d > now - 36 * 36e5 && d <= now)) d = now - 24 * 36e5;                                          // phone's local midnight, sanity-checked
  var add = function (rep, t, to, src) {
    var ms = Date.parse(t); if (!(ms >= d) || src === 'bulk' || !FA.KNOCK[to]) return;
    var o = by[rep] = by[rep] || { rep: rep, knocks: 0, contacts: 0, sold: 0, t: [] }; o.knocks++; o.t.push(ms); if (FA.CONTACT[to]) o.contacts++; if (to === 'SOLD') o.sold++;
  };
  var cut = new Date(d - 36e5).toISOString();                                                           // audit: skip old rows before JSON.parse (server_ts is ISO)
  rows.forEach(function (x) { if (x.type !== 'status' || (x.server_ts instanceof Date ? x.server_ts.toISOString() : String(x.server_ts)) < cut) return; var e; try { e = JSON.parse(x.json); } catch (er) { return; } add(x.rep, e.device_ts, e.to, e.source); });
  fresh.forEach(function (e) { add(e.rep, e.device_ts, e.to, e.source); });
  return Object.keys(by).map(function (k) { var o = by[k], s = faStreak_(o.t.sort(function (a, b) { return a - b; }), now);
    return { rep: k, knocks: o.knocks, contacts: o.contacts, sold: o.sold, streak: s[0], best: s[1] }; }).sort(function (a, b) { return b.sold - a.sold || b.knocks - a.knocks; });
}
function faStreak_(t, now) {                                                                             // [current run (0 once idle > 20 min), best run today]
  var run = 0, best = 0; t.forEach(function (ms, i) { run = i && ms - t[i - 1] <= FA.STREAK_GAP_MS ? run + 1 : 1; if (run > best) best = run; });
  return [t.length && now - t[t.length - 1] <= FA.STREAK_GAP_MS ? run : 0, best];
}
