// Canvassing App 3.7 — Settings > Platform (Doorway staff only): every company, its seats, and its settings; plus the default values.
// The tab is only shown when am_platform_admin() says so, and every RPC re-checks it on the server.
(function () {
  'use strict';
  const DF = window.DF, $ = s => DF.$(s);
  let data = null, cur = null;
  const msg = (t, bad) => { const el = $('#pl-msg'); el.textContent = t || ''; el.hidden = !t; el.classList.toggle('bad', !!bad); };
  const done = (r, okText) => { if (r && r.ok) { msg(okText, false); return true; } msg(r && r.message || 'That did not work.', true); return false; };

  function paint() {
    $('#pl-body').innerHTML = (data.orgs || []).map(o => '<tr data-id="' + DF.esc(o.id) + '"><td>' + DF.esc(o.name) + '<small>' + DF.esc(o.slug) + '</small></td><td>' + o.seats.used + ' / ' + o.seats.limit + '</td><td>' + DF.esc(o.owner || '') + '</td><td><button type="button" class="btn pl-edit">Edit</button></td></tr>').join('');
    const defaults = {}; data.defs.forEach(d => { defaults[d.key] = d.default_val; });
    DF.accessForm.build($('#pl-defaults'), data.defs, defaults, { all: true });
    if (cur) edit(cur);
  }
  async function refresh() { const r = await DF.dataStore.rpc('platform_list_orgs'); if (!r || !r.ok) { msg(r && r.message || 'Could not load.', true); return null; } data = r; paint(); return r; }
  function edit(id) {
    cur = id; const o = data.orgs.find(x => x.id === id); if (!o) return;
    $('#pl-edit').hidden = false; $('#pl-edit-title').textContent = o.name + ' · ' + o.seats.used + ' / ' + o.seats.limit + ' seats';
    DF.accessForm.build($('#pl-set-form'), data.defs, o.settings, { all: true });
  }
  async function saveOrg() { const r = await DF.dataStore.rpc('platform_set_org_settings', { p_org: cur, p_patch: DF.accessForm.read($('#pl-set-form')) }); if (done(r, 'Saved for this company.')) await refresh(); return r; }
  async function saveDefaults() {
    const vals = DF.accessForm.read($('#pl-defaults')); let last = null;
    for (const d of data.defs) { if (!(d.key in vals) || JSON.stringify(vals[d.key]) === JSON.stringify(d.default_val)) continue; last = await DF.dataStore.rpc('platform_set_default', { p_key: d.key, p_value: vals[d.key] }); if (!done(last)) return last; }
    msg('Defaults saved.', false); await refresh(); return last;
  }
  function init() {
    if (!$('#pl-body')) return;
    $('#pl-body').addEventListener('click', e => { const tr = e.target.closest('tr'); if (tr && e.target.closest('.pl-edit')) edit(tr.dataset.id); });
    $('#pl-save').addEventListener('click', saveOrg); $('#pl-save-defaults').addEventListener('click', saveDefaults);
    DF.bus.on('team:pane', p => { if (p === 'platform') refresh(); });
  }
  DF.platform = { init, refresh, edit, saveOrg, saveDefaults };
})();
