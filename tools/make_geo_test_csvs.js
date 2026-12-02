#!/usr/bin/env node
// Builds the FAKE test CSVs for the address-first importer (tests/fixtures/geo/*.csv). Addresses come from the public demo door index (app/demo/doors.js: OSM address
// points, no residents) or are obviously fake (DEMO / FAKE / NOWHERE). Names are "Sample" people, phones are 303-555-xxxx. Nothing here is a real lead; run again for identical output.
const fs = require('fs'), vm = require('vm'), path = require('path');
const G = require('../app/import/GeoCore.js'), C = require('../app/import/CsvFormat.js');
const win = {}; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'demo', 'doors.js'), 'utf8'), { window: win });
const D = win.CA_DEMO_DOORS, doors = D.rows, OUT = process.env.CA_GEO_FIX || path.join(__dirname, '..', 'tests', 'fixtures', 'geo');   // tools/ship.sh builds them into test-logs/ for every run (never published)
const mpd = lat => ({ n: 110540, e: 111320 * Math.cos(lat * Math.PI / 180) });
const shift = (lat, lng, east, north) => ({ lat: +(lat + north / mpd(lat).n).toFixed(6), lng: +(lng + east / mpd(lat).e).toFixed(6) });
const insideAny = p => doors.some(d => G.inRing([p.lng, p.lat], d[5]));
const far = (d, m) => { for (const a of [0, 90, 180, 270, 45, 135, 225, 315]) { const p = shift(d[0], d[1], m * Math.sin(a * Math.PI / 180), m * Math.cos(a * Math.PI / 180)); if (!insideAny(p)) return p; } throw new Error('no open spot'); };
const otherRoof = (d, min) => { const o = doors.find(x => x !== d && G.haversine({ lat: x[0], lng: x[1] }, { lat: d[0], lng: d[1] }) > min); return { lat: o[0], lng: o[1] }; };
const first = ['Alex', 'Jamie', 'Riley', 'Quinn', 'Taylor', 'Jordan', 'Casey', 'Morgan'];
let n = 0;
function row(address, city, state, zip, lat, lng, note) {
  n++; const i = n - 1;
  return { 'Assigned to (email)': '', 'Assigned to (name)': '', Status: i % 5 === 0 ? 'Wireless Likely' : 'Prospects', 'Business Name': '', 'First Name': first[i % 8], 'Last Name': 'Sample', Phone: '303-555-' + String(1000 + n),
    Email: '', Address: address, 'Apt/Suite': '', City: city, 'State/Region': state, 'Postal Code': zip, Country: 'US', Latitude: lat, Longitude: lng, 'Campaign Name': 'DEMO GEO TEST',
    Notes: 'LUID DEMOG' + String(n).padStart(6, '0') + (note ? ' · ' + note : ''), Appointment: '', 'Date Created': '2026-12-01 09:00', 'Date Updated': '2026-12-01 09:00', Pack_ID: 'DEMO-GEO-P01',
    LUID: 'DEMOG' + String(n).padStart(6, '0'), Wireless_Tier: i % 2 ? 'strong' : 'likely', Wireless_activation_date: '', Possible_stale_address: 'N', Release_date: '2026-11-01', Newly_released: 'N' };
}
const at = (d, p, note) => row(d[2] + ' ' + d[3], D.city, D.state, d[4], p.lat, p.lng, note);
const rows = [];
for (let i = 0; i < 8; i++) rows.push(at(doors[i], shift(doors[i][0], doors[i][1], 3, 2), 'verified: 3.6 m'));
for (let i = 8; i < 11; i++) rows.push(at(doors[i], shift(doors[i][0], doors[i][1], 40, 0), 'accepted_check: about 40 m east'));
for (let i = 11; i < 14; i++) rows.push(at(doors[i], far(doors[i], 150), 'corrected: about 150 m away in open ground'));
for (let i = 14; i < 16; i++) rows.push(at(doors[i], otherRoof(doors[i], 150), 'mismatch_review: on another roof 150+ m away'));
for (let i = 16; i < 18; i++) rows.push(at(doors[i], { lat: doors[i][1], lng: doors[i][0] }, 'lat/lng reversed in the file'));
for (let i = 18; i < 20; i++) rows.push(at(doors[i], { lat: '', lng: '' }, 'no coordinates: geocode from the address'));
rows.push(at(doors[20], { lat: 0, lng: 0 }, '0,0 coordinates'));
rows.push(row('101 DEMO ST', 'AURORA', 'CO', '80013', 39.6681, -104.7612, 'fake address, coordinates only (not checked)'));
rows.push(row('105 DEMO ST', 'AURORA', 'CO', '80013', 39.6683, -104.7609, 'fake address, coordinates only (not checked)'));
rows.push(row('999 NOWHERE DEMO ST', 'AURORA', 'CO', '80013', '', '', 'fake address, no coordinates: cannot be placed'));
rows.push(row('10 FAKE ST', 'BOSTON', 'MA', '02134', 42.3601, -71.0589, 'zip keeps its leading zero'));
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'geo_mixed_28col.csv'), C.toCsv([C.HEADERS].concat(C.rowsFor(rows))));
// 5 address-only rows (+1 not found)
const only = [];
n = 100; for (let i = 21; i < 26; i++) only.push(row(doors[i][2] + ' ' + doors[i][3], D.city, D.state, doors[i][4], '', '', 'address only'));
only.push(row('7 NOWHERE DEMO CT', 'AURORA', 'CO', '80013', '', '', 'not found'));
fs.writeFileSync(path.join(OUT, 'geo_address_only_28col.csv'), C.toCsv([C.HEADERS].concat(C.rowsFor(only))));
// the 21-column core only (no extras)
n = 200; const core = [row(doors[30][2] + ' ' + doors[30][3], D.city, D.state, doors[30][4], doors[30][0], doors[30][1], 'exact point'), row(doors[31][2] + ' ' + doors[31][3], D.city, D.state, doors[31][4], doors[31][0] + 0.0003, doors[31][1], 'about 33 m north')];
fs.writeFileSync(path.join(OUT, 'geo_21col_core.csv'), C.toCsv([C.HEADERS_21].concat(core.map(o => C.HEADERS_21.map(h => o[h] == null ? '' : o[h])))));
console.log('wrote 3 CSVs in ' + path.relative(process.cwd(), OUT) + ': ' + rows.length + ' + ' + only.length + ' + ' + core.length + ' rows');
