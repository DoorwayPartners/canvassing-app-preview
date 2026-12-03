// Canvassing App 3.7 — Settings > Access (Supabase mode): seat meter, invite / resend / revoke, turn people on or off, change roles, company settings.
// The screen only SHOWS what org_admin_state returns for the signed-in role and only CALLS the RPCs; the server (RLS, triggers, RPCs) decides everything.
(function () {
  'use strict';
  const DF = window.DF, $ = s => DF.$(s);
  let st = null, platform = null, nameEdited = false;
  const live = () => !!(DF.dataStore && DF.dataStore.FLAG);
  const seatsCopy = () => (window.CA_COPY && CA_COPY.seats) || {};
  const accCopy = () => (window.CA_COPY && CA_COPY.access) || {};
  const C = () => DF.accessCampaigns;
  const roleOf = () => (st && st.role) || (DF.auth && String(DF.auth.role || '').toLowerCase()) || '';
  const mine = () => C().mineOf(DF.auth, DF.roster);
  function pickedCamps() {
    const all = $('#ac-camp-all'); if (C().canStar(roleOf(), mine()) && all && all.checked) return ['*'];
    return C().payload(roleOf(), mine(), Array.from(document.querySelectorAll('#ac-camps-list input[type=checkbox][data-camp]:checked')).map(i => i.dataset.camp), !!(all && all.checked));
  }
  function paintCamps() {
    const box = $('#ac-campaigns'), listEl = $('#ac-camps-list'), help = $('#ac-camps-help'); if (!box || !listEl) return;
    const copy = accCopy(), star = C().canStar(roleOf(), mine()), opts = C().options(roleOf(), mine(), DF.campaigns && DF.campaigns());
    box.hidden = false; const leg = box.querySelector('legend'); if (leg) leg.textContent = copy.campaignsLabel || 'Campaigns';
    if (help) help.textContent = star ? (copy.campaignsStarHelp || '') : (copy.campaignsHelp || '');
    const items = (star ? '<label class="ac-camp"><input type="checkbox" id="ac-camp-all" checked> ' + DF.esc(copy.campaignsAll || 'All campaigns') + '</label>' : '') +
      opts.map(c => '<label class="ac-camp"><input type="checkbox" data-camp="' + DF.esc(c) + '"' + (star ? '' : ' checked') + '> ' + DF.esc(c) + '</label>').join('');
    listEl.innerHTML = items || '';
  }
  const rpc = (fn, a) => DF.dataStore.rpc(fn, a);
  const fmt = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };

  function msg(text, bad) { const el = $('#ac-msg'); el.textContent = text || ''; el.hidden = !text; el.classList.toggle('bad', !!bad); }
  const answer = (r, okText) => { if (r && r.ok) { msg(okText || '', false); return true; } msg(r && r.message || 'That did not work. Try again.', true); if (r && r.seats) paintSeats(r.seats); return false; };

  function paintSeats(s) {
    $('#ac-seats').hidden = !s; if (!s) return;
    $('#ac-seat-text').textContent = 'Seats ' + s.used + ' / ' + s.limit;
    const m = $('#ac-meter'); m.max = Math.max(s.limit, 1); m.value = Math.min(s.used, Math.max(s.limit, 1)); m.classList.toggle('full', s.used >= s.limit);
    $('#ac-seat-note').textContent = s.active + ' active · ' + s.pending + ' pending invite' + (s.pending === 1 ? '' : 's') + (s.used >= s.limit ? ' · ' + (seatsCopy().fullNote || 'Full: contact your workspace admin') : ' · ' + s.free + ' free');
  }
  function paintRoster() {
    const rows = [];
    (st.members || []).forEach(m => {
      const own = m.role === 'owner', me = m.rep_id === st.me, can = st.can_deactivate && !own && !me && (st.role === 'owner' || m.role === 'rep');
      const roleCell = st.role === 'owner' && !own && !me ? '<select class="ac-role-sel" aria-label="Role"><option value="rep"' + (m.role === 'rep' ? ' selected' : '') + '>Rep</option><option value="manager"' + (m.role === 'manager' ? ' selected' : '') + '>Manager</option></select>' : DF.esc(m.role === 'rep' ? 'Rep' : m.role === 'manager' ? 'Manager' : 'Owner');
      rows.push('<tr data-kind="member" data-id="' + DF.esc(m.rep_id) + '"><td>' + DF.esc(m.name) + '</td><td>' + roleCell + '</td><td>' + (m.active ? 'Active' : 'Off') + '</td><td>' + (can ? '<button type="button" class="btn ac-toggle">' + (m.active ? 'Turn off' : 'Turn on') + '</button>' : '') + '</td></tr>');
    });
    (st.invites || []).forEach(i => rows.push('<tr data-kind="invite" data-id="' + i.id + '" data-rep="' + DF.esc(i.rep_id) + '"><td>' + DF.esc(i.name) + '</td><td>' + DF.esc(i.role === 'manager' ? 'Manager' : 'Rep') + '</td><td>' + (i.expired ? 'Invite expired' : 'Invited · until ' + fmt(i.exp)) + '</td><td><button type="button" class="btn ac-resend">New link</button> <button type="button" class="btn ac-revoke">Revoke</button></td></tr>'));
    $('#ac-body').innerHTML = rows.join('');
  }
  function paintForm() {
    const f = $('#ac-invite'), roles = st.invitable_roles || [];
    f.hidden = !(st.can_invite && roles.length);
    $('#ac-role').innerHTML = [['rep', 'Rep'], ['manager', 'Manager']].filter(r => roles.includes(r[0])).map(r => '<option value="' + r[0] + '">' + r[1] + '</option>').join('');
    $('#ac-note').hidden = st.can_invite && roles.length; $('#ac-note').textContent = st.can_invite ? '' : 'Your owner has not turned on inviting for managers.';
    if (st.can_invite && roles.length) paintCamps();
  }
  function paintSettings() {
    const box = $('#ac-settings'); box.hidden = st.role !== 'owner' || !st.defs; if (box.hidden) return;
    DF.accessForm.build($('#ac-set-form'), st.defs, st.settings);
    const lim = st.defs.find(d => d.key === 'seat_limit'); $('#ac-limit-note').textContent = lim ? (seatsCopy().limitNote || 'Seat limit: {n} (set by your workspace admin)').replace('{n}', st.settings.seat_limit) : '';
  }
  async function refresh() {
    if (!live()) return null;
    const r = await rpc('org_admin_state'); if (!r || !r.ok) { msg(r && r.message || 'Could not load.', true); return null; }
    st = r; $('#ac-denied').hidden = r.can_manage;
    if (!r.can_manage) { $('#ac-main').hidden = true; return r; }
    $('#ac-main').hidden = false; paintSeats(r.seats); paintForm(); paintRoster(); paintSettings(); return r;
  }

  // ---- invite link (the raw token only ever lives in this phone's clipboard / the box; the server keeps its SHA-256) ----
  const url = tok => DF.admin.inviteUrl(tok);
  async function show(tok) { const u = url(tok); $('#ac-link').value = u; $('#ac-link-row').hidden = false; try { await navigator.clipboard.writeText(u); DF.toast('Invite link copied'); } catch (e) { $('#ac-link').select(); DF.toast('Invite link ready: copy it from the box'); } return u; }
  async function invite(e) {
    if (e) e.preventDefault();
    const name = $('#ac-name').value.trim().slice(0, 40), rep = ($('#ac-rep').value.trim() || DF.admin.slug(name)).slice(0, 40), role = $('#ac-role').value;
    if (!name) { msg('Enter a name.', true); return null; }
    const tok = DF.newToken(), h = await DF.sha256(tok);
    const camps = pickedCamps();
    if (!camps.length) { msg(accCopy().campaignsNeedOne || 'Pick at least one campaign.', true); return null; }
    const r = await rpc('create_invite', { p_rep: rep, p_name: name, p_role: role, p_team: '', p_campaigns: camps, p_color: '', p_token_hash: h });
    if (!answer(r, 'Invite created for ' + name + '.')) return null;
    $('#ac-invite').reset(); nameEdited = false; await show(tok); await refresh(); return r;
  }
  async function resend(id) { const tok = DF.newToken(), r = await rpc('resend_invite', { p_id: Number(id), p_token_hash: await DF.sha256(tok) }); if (!answer(r, 'New link made. The old one no longer works.')) return null; await show(tok); await refresh(); return r; }
  async function revoke(id) { const r = await rpc('revoke_invite', { p_id: Number(id) }); if (answer(r, 'Invite revoked. The seat is free.')) await refresh(); return r; }
  async function toggle(rep, on) { const r = await rpc('set_member_active', { p_rep: rep, p_active: on }); if (answer(r, on ? 'Turned on.' : 'Turned off. Their access ended right away and the seat is free.')) await refresh(); return r; }
  async function setRole(rep, role) { const r = await rpc('set_member_role', { p_rep: rep, p_role: role }); answer(r, 'Role changed.'); await refresh(); return r; }
  async function save() { const r = await rpc('set_org_settings', { p_patch: DF.accessForm.read($('#ac-set-form')) }); if (answer(r, 'Settings saved.')) await refresh(); return r; }
  async function resetDefaults() { const patch = {}; (st.defs || []).filter(d => d.owner_editable).forEach(d => { patch[d.key] = null; }); const r = await rpc('set_org_settings', { p_patch: patch }); if (answer(r, 'Back to the standard settings.')) await refresh(); return r; }
  // Team.js (old "Copy Invite Link" button) lands here in Supabase mode: a new link for that person's open invite
  async function copyFor(repId) { if (!st) await refresh(); const i = (st && st.invites || []).find(x => x.rep_id === repId); return i ? resend(i.id) : null; }

  async function ensureNav() {
    if (!live()) return;
    DF.$$('[data-team="access"]').forEach(b => { b.hidden = false; }); DF.$$('[data-team="reps"]').forEach(b => { b.hidden = true; });
    if (platform === null) { platform = false; const r = await rpc('am_platform_admin'); platform = r === true; }
    DF.$$('[data-team="platform"]').forEach(b => { b.hidden = !platform; });
  }
  function init() {
    if (!$('#ac-body')) return;
    $('#ac-invite').addEventListener('submit', invite);
    $('#ac-name').addEventListener('input', () => { if (!nameEdited) $('#ac-rep').value = DF.admin.slug($('#ac-name').value).slice(0, 40); });   // Rep ID follows the name until the owner edits it
    $('#ac-rep').addEventListener('input', () => { nameEdited = true; });
    $('#ac-save').addEventListener('click', save); $('#ac-reset').addEventListener('click', resetDefaults);
    $('#ac-body').addEventListener('click', e => {
      const tr = e.target.closest('tr'); if (!tr) return;
      if (e.target.closest('.ac-toggle')) { const m = (st.members || []).find(x => x.rep_id === tr.dataset.id); toggle(tr.dataset.id, !(m && m.active)); }
      else if (e.target.closest('.ac-resend')) resend(tr.dataset.id); else if (e.target.closest('.ac-revoke')) revoke(tr.dataset.id);
    });
    $('#ac-body').addEventListener('change', e => { const sel = e.target.closest('.ac-role-sel'); if (sel) setRole(sel.closest('tr').dataset.id, sel.value); });
    DF.bus.on('tab:changed', t => { if (t === 'admin') ensureNav(); });
    DF.bus.on('team:pane', p => { if (p === 'access') { ensureNav(); refresh(); } });
    if (live()) ensureNav();
  }
  DF.access = { init, refresh, invite, resend, revoke, toggle, setRole, save, copyFor, isPlatform: () => platform === true, state: () => st, rpc };
})();
