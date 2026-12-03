// Canvassing App 3.0 — Team tab (Owner + Managers): Reps (AdminRoster.js) | Import (LeadImport.js) | History (imports + undo) | Pins (pin editor,
// PinStudio.js) | Connect (Owner: API keys + webhook, Connect.js). This file: the segment switch, invite links and the status pin inventory.
// Replaces Doorway Field's AdminPanel (campaign manager, old roster form, outbox and Sync URL controls were cut; archived under legacy/).
(function () {
  'use strict';
  const DF = window.DF;
  const $ = s => DF.$(s);
  const slug = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const COLOR = /^#[0-9a-f]{6}$/i;
  let pane = 'settings';

  function show(p) {
    if (DF.dataStore && DF.dataStore.FLAG && p === 'reps') p = 'access';                 // Supabase mode: the Access tab replaces the PIN-era Team list
    if (p === 'access' && !(DF.dataStore && DF.dataStore.FLAG)) p = 'reps';
    if (p === 'platform' && !(DF.access && DF.access.isPlatform())) p = 'settings';
    if (p === 'connect' && !DF.isOwner()) p = DF.isManager() ? 'reps' : 'settings';
    if (p !== 'settings' && !DF.isManager()) p = 'settings';
    pane = p;
    DF.$$('.team-seg button').forEach(b => b.classList.toggle('on', b.dataset.team === p));
    DF.$$('.team-pane').forEach(el => { el.hidden = el.dataset.pane !== p; });
    DF.bus.emit('team:pane', p);
    if (p === 'pins') renderInventory();
    if (p === "history" && DF.imports.renderHistory) DF.imports.renderHistory();
    return p;
  }

  // ---- 1-tap invite link: ?token=<random> only. The roster keeps just the SHA-256 of the token (+ 7-day expiry); the invite event carries the
  // profile to the private Sync endpoint, which answers redeem_invite. No name, id or role ever sits in the shareable URL. ----
  const inviteUrl = token => location.href.split('#')[0].split('?')[0] + '?token=' + token + (DF.dataStore && DF.dataStore.FLAG ? '&backend=' + DF.dataStore.target : '');
  async function copyInvite(id) {
    if (DF.dataStore && DF.dataStore.FLAG) return DF.access.copyFor(id);                  // Supabase mode: invites are made by the seat-checked create_invite RPC, never the old sync event
    const r = DF.roster.get(id); if (!r || !DF.isOwner() || r.role === 'Owner') return null;
    const token = DF.newToken(), h = await DF.sha256(token), exp = Date.now() + 7 * 864e5;
    await DF.roster.save(DF.roster.all().map(x => x.id === r.id ? Object.assign({}, x, { invite: { h, exp } }) : x));
    DF.sync.append({ type: 'invite', rep: r.id, name: r.name, role: r.role, team: r.team || '', campaigns: r.campaigns || [], color: r.color, pin: r.pin || '', pin_digits: r.pin && r.pin_digits === 6 ? 6 : undefined, h, exp });
    const url = inviteUrl(token); $('#invite-out').value = url; $('#invite-row').hidden = false;
    try { await navigator.clipboard.writeText(url); DF.toast('Invite Link Copied!'); }
    catch (e) { $('#invite-out').select(); DF.toast('Invite link ready: copy it from the box'); }
    DF.sync.flush();
    return url;
  }

  // ---- Status Pin Inventory ----
  const FLAGS = [['menu', 'Menu'], ['knock', 'Knock'], ['contact', 'Contact'], ['lock', 'Soft-lock']];
  function renderInventory() {
    $('#inv-body').innerHTML = DF.sync.STATUS.map(s => '<tr data-code="' + s.code + '"><td><button type="button" class="pin-pv" aria-label="Edit ' + DF.esc(s.label) + ' pin"><img alt="" src="' + DF.pins.pinUrl(s, '#ffffff') +
      '"></button> <span class="status-chip chip-' + s.code + '">' + DF.esc(s.short) + '</span></td>' +
      '<td><input class="i-label" value="' + DF.esc(s.label) + '" maxlength="30"></td><td><input class="i-icon" value="' + DF.esc(s.icon) + '" maxlength="2"></td><td><input class="i-color" type="color" value="' + (COLOR.test(s.color) ? s.color : '#888888') + '"></td>' +
      FLAGS.map(f => '<td><input type="checkbox" class="i-' + f[0] + '"' + (s[f[0]] ? ' checked' : '') + (f[0] === 'lock' && s.code === 'SOLD' ? ' disabled title="SOLD is never locked"' : '') + '></td>').join('') + '</tr>').join('');
  }
  async function saveInventory() {
    if (!DF.isManager()) return null;
    const over = {};
    DF.$$('#inv-body tr').forEach(tr => {
      const code = tr.dataset.code, d = DF.sync.DEFAULTS.find(x => x.code === code), v = { label: DF.$('.i-label', tr).value.trim() || d.label, icon: DF.$('.i-icon', tr).value.trim() || d.icon,
        color: COLOR.test(DF.$('.i-color', tr).value) ? DF.$('.i-color', tr).value : d.color };
      FLAGS.forEach(f => { v[f[0]] = DF.$('.i-' + f[0], tr).checked ? 1 : 0; });
      if (code === 'SOLD') v.lock = 0;                                    // owner rule: SOLD stays editable / resettable
      const diff = {}; Object.keys(v).forEach(k => { if (v[k] !== d[k]) diff[k] = v[k]; });
      if (Object.keys(diff).length) over[code] = diff;
    });
    await DF.sync.setMeta('statuses', over);
    renderInventory(); DF.ringCss(); DF.pins.paint(); DF.toast('Status Pin Inventory saved');
    return over;
  }

  function render() { show(pane); }
  function init() {
    DF.$$('.team-seg button').forEach(b => b.addEventListener('click', () => show(b.dataset.team)));
    $('#inv-save').addEventListener('click', saveInventory);
    $('#inv-reset').addEventListener('click', async () => { if (!DF.isManager()) return; await DF.sync.setMeta('statuses', {}); renderInventory(); DF.ringCss(); });
    DF.bus.on('tab:changed', t => { if (t === 'admin') render(); });
  }

  DF.admin = { init, render, show, pane: () => pane, inviteUrl, copyInvite, renderInventory, saveInventory, slug };
})();
