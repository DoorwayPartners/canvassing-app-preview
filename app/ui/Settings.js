// Canvassing App 3.3 — Settings pane inside the More tab: map Key (legend), overlay switches, Lock north,
// install hint, and preview-only brand / stress tools. The map itself stays clear of these extras.
(function () {
  'use strict';
  const DF = window.DF;
  const $ = s => DF.$(s);

  function paint() {
    const lock = $('#set-lock'); if (lock) lock.checked = !!(DF.tools && DF.tools.lockNorth());
    const hint = $('#set-install-hint'), go = $('#set-install');
    if (hint) hint.textContent = DF.pwa && DF.pwa.standalone && DF.pwa.standalone()
      ? 'This phone already has the app on the home screen.'
      : 'Add this app to your home screen for a full-screen field view.';
    if (go) go.hidden = !!(DF.pwa && DF.pwa.standalone && DF.pwa.standalone());
    const pv = DF.$$('#view-admin .preview-only');
    pv.forEach(el => { el.hidden = DF.cfg.DEMO !== 'on'; });
    const brand = $('#set-brand');
    if (brand && DF.brandKit) brand.innerHTML = DF.brandKit.list().map(b => '<option value="' + DF.esc(b.id) + '"' + (DF.brand && b.id === DF.brand.id ? ' selected' : '') + '>' + DF.esc(b.name) + '</option>').join('');
    const pr = $('#set-partner'); if (pr && DF.brandKit) pr.innerHTML = '<option value="">None (just the shell theme)</option>' + DF.brandKit.partnerList().map(b => '<option value="' + DF.esc(b.id) + '"' + (DF.brand && DF.brand.partner && b.id === DF.brand.partner.id ? ' selected' : '') + '>' + DF.esc(b.name) + '</option>').join('');
    if (DF.quickFilters && DF.quickFilters.legend) DF.quickFilters.legend();
  }

  function init() {
    const lock = $('#set-lock');
    if (lock) lock.addEventListener('change', e => {
      DF.tools.setLockNorth(e.target.checked);
      const me = $('#me-lock'); if (me) me.checked = e.target.checked;
      DF.toast(e.target.checked ? 'Map locked north' : 'Two-finger rotate is on');
    });
    const go = $('#set-install');
    if (go) go.addEventListener('click', () => { if (DF.pwa && DF.pwa.install) DF.pwa.install(); else if (DF.pwa && DF.pwa.check) DF.pwa.check(); });
    const brand = $('#set-brand');
    if (brand) brand.addEventListener('change', e => { DF.brandKit.set(e.target.value); DF.card.buildMenu(); DF.toast('Brand: ' + DF.brand.name); paint(); });
    const partner = $('#set-partner');
    if (partner) partner.addEventListener('change', e => { DF.brandKit.setPartner(e.target.value); DF.toast(DF.brand.partner ? 'Partner: ' + DF.brand.partner.name : 'Partner removed'); paint(); });
    const stress = $('#set-stress');
    if (stress) stress.addEventListener('click', () => {
      if (!DF.clusters || !DF.clusters.stress) return;
      const n = DF.clusters.stress(3000);
      DF.toast((n || 3000).toLocaleString() + ' test pins added (not saved)');
    });
    DF.bus.on('tab:changed', t => { if (t === 'admin') paint(); });
    DF.bus.on('team:pane', p => { if (p === 'settings') paint(); });
  }

  DF.settings = { init, paint };
})();
