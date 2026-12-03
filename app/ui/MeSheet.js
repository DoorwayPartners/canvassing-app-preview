// Canvassing App 3.0 — Me sheet (tap your name, top right): Auto-next door, Lock north, Export, Sync now (+ plain status), Brand switch (preview
// builds only), Refresh app, Sign out, version. Settings are kept per phone.
(function () {
  'use strict';
  const DF = window.DF;
  const $ = s => DF.$(s);
  const WORDS = { synced: 'All knocks are synced.', syncing: 'Syncing…', pending: 'Knocks are waiting to send.', offline: 'No connection: knocks are saved on this phone and send later.', local: 'This phone is not connected to a server.' };
  function syncText() { const n = DF.sync.queueSize(); return (WORDS[DF.syncLabel] || '') + (n ? ' ' + n + ' waiting.' : ''); }
  function open() {
    $('#me-title').textContent = DF.auth.name + ' · ' + DF.auth.role;
    $('#me-auto').checked = DF.store.get('auto_next', DF.cfg.FEATURES.autoNext) !== false;
    $('#me-lock').checked = DF.tools.lockNorth();
    $('#me-sync-text').textContent = syncText();
    $('#me-version').textContent = (DF.brand ? DF.brand.name + (DF.brand.partner ? ' for ' + DF.brand.partner.name : '') + ' · ' : '') + 'v' + DF.cfg.VERSION + (DF.cfg.DEMO === 'on' ? ' · preview (fake data)' : '');
    DF.$$('.preview-only').forEach(el => { el.hidden = DF.cfg.DEMO !== 'on'; });
    $('#me-brand').innerHTML = DF.brandKit.list().map(b => '<option value="' + DF.esc(b.id) + '"' + (DF.brand && b.id === DF.brand.id ? ' selected' : '') + '>' + DF.esc(b.name) + '</option>').join('');
    const pr = $('#me-partner'); if (pr) pr.innerHTML = '<option value="">None (just the shell theme)</option>' + DF.brandKit.partnerList().map(b => '<option value="' + DF.esc(b.id) + '"' + (DF.brand && DF.brand.partner && b.id === DF.brand.partner.id ? ' selected' : '') + '>' + DF.esc(b.name) + '</option>').join('');
    DF.openModal('modal-me');
  }
  function init() {
    $('#me-auto').addEventListener('change', e => { DF.store.set('auto_next', e.target.checked); DF.toast(e.target.checked ? 'Auto-next on' : 'Auto-next off'); });
    $('#me-lock').addEventListener('change', e => { DF.tools.setLockNorth(e.target.checked); DF.toast(e.target.checked ? 'Map locked north' : 'Rotate + tilt on'); });
    $('#me-export').addEventListener('click', () => { DF.closeModal('modal-me'); DF.exporter.open(); });
    $('#me-sync').addEventListener('click', () => { $('#me-sync-text').textContent = 'Syncing…'; DF.sync.flush().then(() => { $('#me-sync-text').textContent = syncText(); }); });
    $('#me-brand').addEventListener('change', e => { DF.brandKit.set(e.target.value); DF.card.buildMenu(); DF.toast('Brand: ' + DF.brand.name); open(); });
    $('#me-partner').addEventListener('change', e => { DF.brandKit.setPartner(e.target.value); DF.toast(DF.brand.partner ? 'Partner: ' + DF.brand.partner.name : 'Partner removed'); open(); });
    $('#me-signout').addEventListener('click', () => { DF.closeModal('modal-me'); DF.signOut(); });
    DF.bus.on('sync:state', () => { if ($('#modal-me').classList.contains('open')) $('#me-sync-text').textContent = syncText(); });
  }
  DF.me = { init, open, syncText };
})();
