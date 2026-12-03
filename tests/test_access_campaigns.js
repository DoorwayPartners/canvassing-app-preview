// QA: invite campaign payload for a scoped manager, an owner, and a manager with '*'.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'app', 'ui', 'AccessCampaigns.js'), 'utf8');
const ctx = { window: { DF: {} } }; vm.runInNewContext(src, ctx);
const C = ctx.window.DF.accessCampaigns;
let pass = 0, fail = 0;
const ok = (c, n, info) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (info !== undefined ? '  → ' + JSON.stringify(info) : '')); } };

ok(C.canStar('owner', []), 'owner can grant * even with an empty personal list');
ok(C.canStar('Owner', ['west']), 'owner role is case-insensitive');
ok(C.canStar('manager', ['*']), 'manager who has * can grant *');
ok(!C.canStar('manager', ['west', 'east']), 'scoped manager cannot grant *');

ok(C.options('manager', ['west', 'east'], ['west', 'east', 'north']).join() === 'west,east', 'scoped manager sees only their campaigns', C.options('manager', ['west', 'east'], ['west', 'east', 'north']));
ok(C.options('owner', ['*'], ['west', 'north']).join() === 'west,north', 'owner sees the org campaign list (not a lone *)');

ok(C.payload('manager', ['west', 'east'], ['west', 'east'], false).join() === 'west,east', 'scoped manager default payload is their own campaigns');
ok(C.payload('manager', ['west', 'east'], ['west', 'north'], false).join() === 'west', 'scoped manager cannot sneak in a campaign they do not have');
ok(C.payload('manager', ['west', 'east'], ['*'], true).join() === '', 'scoped manager sending * is refused (empty = form will block)');
ok(C.payload('owner', ['*'], [], true).join() === '*', 'owner with All campaigns checked sends *');
ok(C.payload('manager', ['*'], [], true).join() === '*', 'manager with * and All campaigns checked sends *');
ok(C.payload('owner', ['*'], ['west'], false).join() === 'west', 'owner who picks a list sends that list, not *');
ok(C.mineOf({ campaigns: ['west'] }, null).join() === 'west', 'mineOf reads profiles.campaigns off the signed-in user');

console.log('\n' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
