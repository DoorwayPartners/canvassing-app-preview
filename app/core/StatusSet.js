// Canvassing App 3.2 — StatusSet: the disposition set that matches the SalesRabbit+ workspace (21 statuses). One table feeds the pins, the door card,
// the lasso sheet, filters, import and export. Codes are STABLE: the codes the app already used (NEW NH1 NH2 NH3 GB P_GB SOLD NI APPT PVL CCI CST) keep working
// (old demo data, events and CSVs migrate for free); only their names changed to the SalesRabbit names. Nine new codes were added.
// Row = [code, label, short, colour, icon, menu, knock, contact, ring]. knock = counts as a door knock; contact = counts as a contact (leaderboard).
(function () {
  'use strict';
  const DF = window.DF;
  const ROWS = [
    ['NEW', 'Prospects', 'New', '#58C322', '⌖', 1, 0, 0],
    ['NH1', 'Not Home 1', 'NH1', '#7cc4f5', '?', 1, 1, 0], ['NH2', 'Not Home 2', 'NH2', '#3a8fe0', '?', 1, 1, 0], ['NH3', 'Not Home 3', 'NH3', '#1c4f9c', '?', 1, 1, 0],
    ['GB', 'Go Back', 'GB', '#ff5fa2', '↺', 1, 1, 1], ['P_GB', 'Priority Go Back', 'P GB', '#f2b705', '★', 1, 1, 1],
    ['SOLD', 'Fiber Slap!', 'SOLD', '#1e8e3e', '$', 1, 1, 1],                      // the sale
    ['NI', 'Not Interested', 'NI', '#e53935', '✕', 1, 1, 1],
    ['CELL', 'Cell Phone', 'Cell', '#ab47bc', '📱', 1, 1, 0],
    ['APPT', 'Appointment Set', 'APPT', '#00a3a3', '◷', 1, 1, 1], ['APPT_MISS', 'Appointment Missed', 'Missed', '#b45309', '⚠', 1, 0, 0],
    ['NQ', 'Not Qualified', 'NQ', '#6b7280', '⚠', 1, 1, 1],
    ['CST', 'Customer', 'Cust', '#2350d8', '✓', 1, 0, 0],
    ['NREL', 'New Release', 'New Rel', '#26a69a', '⚑', 1, 0, 0], ['CCI', 'CCI', 'CCI', '#2d9cdb', 'C', 1, 0, 0],
    ['PVL', 'Possible Vacant Lot', 'PVL', '#a68a64', '▢', 1, 0, 0], ['EREL', 'Earlier Release', 'Early Rel', '#78909c', '⌛', 1, 0, 0],
    ['WRL', 'Wireless Likely', 'WRL', '#8b0000', '☎', 1, 0, 0],                       // dark red phone
    ['WRM', 'Wireless Maybe', 'WRM', '#5ec8f2', '☎', 1, 0, 0],                       // light blue phone
    ['CDSL', 'Current DSL', 'DSL', '#ff3b30', '☎', 1, 0, 0],                         // red phone
    ['WCUST', 'Wireless Customer', 'Wireless Cust', '#ff9a9a', '☎', 1, 0, 0]          // light red phone
  ];
  // Names a CSV / SalesRabbit export may carry → our code. (Labels, short names and old names; matching is upper-case.)
  const ALIAS = {};
  ROWS.forEach(r => { [r[1], r[2], r[0].replace(/_/g, ' ')].forEach(n => { ALIAS[n.toUpperCase()] = r[0]; }); });
  Object.assign(ALIAS, { 'P GB': 'P_GB', PGB: 'P_GB', 'PITCHED – GO BACK': 'P_GB', 'PITCHED - GO BACK': 'P_GB', PROSPECT: 'NEW', 'PROSPECTS (NEW)': 'NEW', CCI_PROSPECT: 'CCI', CUSTOMER: 'CST', EXISTING_CUSTOMER: 'CST',
    'EXISTING CUSTOMER': 'CST', SOLD: 'SOLD', SALE: 'SOLD', 'FIBER SLAP': 'SOLD', 'APPOINTMENT': 'APPT', 'NOT HOME': 'NH1', 'APPOINTMENT MISSED': 'APPT_MISS', 'APPT MISSED': 'APPT_MISS',
    'WIRELESS LIKELY': 'WRL', 'WIRELESS MAYBE': 'WRM', 'CURRENT DSL': 'CDSL', 'WIRELESS CUSTOMER': 'WCUST', 'CELL PHONE': 'CELL', 'NOT QUALIFIED': 'NQ', 'NEW RELEASE': 'NREL', 'EARLIER RELEASE': 'EREL' });
  // Door card: the five outcomes reps tap all day (a big colour grid), everything else grouped; never a flat list.
  const TOP = ['NH', 'NI', 'GB', 'APPT', 'SOLD'];
  const GROUPS = [
    { key: 'nocontact', label: 'No Contact', codes: ['CELL', 'PVL', 'APPT_MISS'] },
    { key: 'pitched', label: 'Pitched', codes: ['P_GB', 'WRL', 'WRM'] },
    { key: 'closed', label: 'Closed', codes: ['CST', 'WCUST', 'CDSL', 'NQ'] },
    { key: 'other', label: 'Other', codes: ['NEW', 'CCI', 'NREL', 'EREL'] }
  ];
  const groupOf = code => { const g = GROUPS.find(x => x.codes.includes(code)); return g ? g.key : TOP.includes(code) || /^NH[123]$/.test(code) ? 'top' : 'other'; };
  DF.statusSet = { ROWS, ALIAS, TOP, GROUPS, groupOf };
})();
