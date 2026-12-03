// Doorway Field API — FieldBoard (since 1.2.0, own file since 1.2.1 to keep FieldApi.gs < 230 lines). Same Apps Script project.
// 2.1: the board itself is built in FieldStore.gs (fsBoardCalc_) from the Knocks log; this file keeps the streak rule.
// ---------- Blitz Board: today's knocks / contacts / sold + knock streak (gaps <= 20 min) per rep. Aggregates only: no lead ids, addresses or customers.
function faStreak_(t, now) {                                                                             // [current run (0 once idle > 20 min), best run today]
  var run = 0, best = 0; t.forEach(function (ms, i) { run = i && ms - t[i - 1] <= FA.STREAK_GAP_MS ? run + 1 : 1; if (run > best) best = run; });
  return [t.length && now - t[t.length - 1] <= FA.STREAK_GAP_MS ? run : 0, best];
}
