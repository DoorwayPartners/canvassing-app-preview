// Canvassing App 3.2 — PREVIEW ONLY: which fake demo doors start with which SalesRabbit-style status, so every status (and every pin colour / icon) shows on the map.
// Index = position in demo/doors.js. Doors 0-5, 20-22 and 30-37 stay New (demo.js gives 20-22 and 30-37 earlier knocks for the leaderboard; the specs open the first doors), and most of Blake's doors stay New too.
window.CA_DEMO_STATUSES = (function () {
  const plan = { WRL: [6, 9, 12, 15, 50, 51], WRM: [7, 10, 13, 16, 52, 53], CDSL: [8, 38], WCUST: [11, 39], CELL: [14, 56], NQ: [17], APPT_MISS: [18], CST: [19, 57], NREL: [23, 54], EREL: [24, 55], CCI: [25, 58], PVL: [40], P_GB: [59] };
  const out = {}; Object.keys(plan).forEach(code => plan[code].forEach(i => { out[i] = code; })); return out;
})();
