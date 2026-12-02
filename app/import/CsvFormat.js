// Canvassing App — CsvFormat: the Doorway SalesRabbit CSV format (21 columns, then 7 extras = 28), UTF-8 with BOM, zips as 5-digit TEXT.
// Pure helpers (browser: window.CA_CSV, Node: require): read / detect / write. The import screen itself reads files through ui/LeadImport.js, which already
// strips the BOM and keeps every unmapped column as extra info; this module names the format, checks a header against it and writes CSVs back out.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.CA_CSV = factory(); })(this, function () {
  'use strict';
  const HEADERS_21 = ['Assigned to (email)', 'Assigned to (name)', 'Status', 'Business Name', 'First Name', 'Last Name', 'Phone', 'Email', 'Address', 'Apt/Suite', 'City', 'State/Region',
    'Postal Code', 'Country', 'Latitude', 'Longitude', 'Campaign Name', 'Notes', 'Appointment', 'Date Created', 'Date Updated'];
  const EXTRAS = ['Pack_ID', 'LUID', 'Wireless_Tier', 'Wireless_activation_date', 'Possible_stale_address', 'Release_date', 'Newly_released'];
  const HEADERS = HEADERS_21.concat(EXTRAS), BOM = '\uFEFF';
  const key = h => String(h).toLowerCase().replace(/[^a-z0-9]/g, '');
  function parse(text) {                                   // RFC 4180: quotes, CRLF / LF, BOM; every cell stays TEXT (zip 02134 keeps its zero)
    const rows = []; let row = [], cell = '', q = false; text = String(text).replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(v => String(v).trim() !== ''));
  }
  const cellOut = v => { v = v == null ? '' : String(v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const toCsv = rows => BOM + rows.map(r => r.map(cellOut).join(',')).join('\r\n') + '\r\n';
  // header row -> { format: doorway28 | doorway21 | salesrabbit | other, missing: [..21 names not found], extras: [extras present] }
  function detect(head) {
    const k = head.map(key), has = h => k.includes(key(h)), missing = HEADERS_21.filter(h => !has(h)), extras = EXTRAS.filter(has);
    const sr19 = HEADERS_21.filter(h => !/^(Campaign Name|Date Updated)$/.test(h)).every(has);
    return { format: !missing.length ? (extras.length === EXTRAS.length ? 'doorway28' : 'doorway21') : sr19 ? 'salesrabbit' : 'other', missing, extras };
  }
  // SalesRabbit / Doorway status names -> the app's real codes (core/StatusSet.js). The original text is always kept as the extra "CSV Status".
  // A test (tests/e2e/csv_status.js) checks every code here exists in the app's status set, with its icon.
  const STATUS_ALIAS = { PROSPECTS: 'NEW', 'PROSPECTS (NEW)': 'NEW', PROSPECT: 'NEW', 'WIRELESS LIKELY': 'WRL', 'WIRELESS MAYBE': 'WRM', 'WIRELESS CUSTOMER': 'WCUST', 'CURRENT DSL': 'CDSL',
    'CELL PHONE': 'CELL', 'FIBER SLAP!': 'SOLD', 'FIBER SLAP': 'SOLD', 'PRIORITY GO BACK': 'P_GB', 'APPOINTMENT SET': 'APPT', 'APPOINTMENT MISSED': 'APPT_MISS', 'NOT QUALIFIED': 'NQ',
    'NEW RELEASE': 'NREL', 'EARLIER RELEASE': 'EREL', 'POSSIBLE VACANT LOT': 'PVL', CUSTOMER: 'CST', 'NOT HOME 1': 'NH1', 'NOT HOME 2': 'NH2', 'NOT HOME 3': 'NH3', 'NOT HOME': 'NH1' };
  const statusAlias = v => STATUS_ALIAS[String(v || '').trim().toUpperCase().replace(/\s+/g, ' ')] || '';
  const zip5 = z => { z = String(z == null ? '' : z).replace(/\D/g, ''); return z ? z.slice(0, 5).padStart(5, '0') : ''; };
  // objects keyed by header name -> rows in the 28-column order (zip forced to 5-digit text)
  const rowsFor = objs => objs.map(o => HEADERS.map(h => h === 'Postal Code' ? zip5(o[h]) : o[h] == null ? '' : o[h]));
  return { STATUS_ALIAS, HEADERS_21, EXTRAS, HEADERS, BOM, parse, toCsv, detect, zip5, rowsFor, statusAlias };
});
