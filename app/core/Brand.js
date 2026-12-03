// Canvassing App 3.9.1 — Brand / theme packs: applies ONE theme pack (app/themes/<id>/theme.json, built into themes/themes.js as window.CA_THEMES) at load.
// Shell theme = ?theme=<id> (preview only) > the phone's saved preview choice (preview only) > config THEME / BRAND (an org setting can feed this via DF.brandKit.fromOrg) > themes/index.json default.
// Hybrid mode = a partner pack INSIDE the shell: ?partner=<id> (preview), saved choice, config PARTNER_THEME or org setting partner_theme. The shell keeps its own colours / logo / name;
// the partner's name + logo show in the top bar badge, the sign-in sheet and Me. Text: page title, top-bar name + logo, sign-in title / subtitle / footer ([data-brand] elements). Colors + fonts: themes/<id>/theme.css.
(function () {
  'use strict';
  const DF = window.DF, B = window.CA_THEMES || { default: 'default', tenants: {} };
  const preview = () => DF.cfg.DEMO === 'on';
  const q = k => { try { return new URLSearchParams(location.search).get(k) || ''; } catch (e) { return ''; } };
  const file = (id, f) => !f ? '' : /^(https?:|data:|themes\/)|\//.test(f) ? f : 'themes/' + id + '/' + f;      // a pack's files are relative to its folder
  const known = id => id && B.tenants[id];
  const shown = id => known(id) && !B.tenants[id].hideFromSwitcher;   // ?theme= and the preview picker only offer visible packs
  const fallback = () => B.default && known(B.default) ? B.default : Object.keys(B.tenants)[0];
  function pick() {
    try { localStorage.removeItem('df.brand'); } catch (e) { /* stale pre-3.9 choice (it pinned phones to the old Doorway look) */ }
    if (preview() && q('theme')) { if (q('theme') === 'default') DF.store.set('brand39', ''); else if (shown(q('theme'))) DF.store.set('brand39', q('theme')); }
    const want = preview() ? DF.store.get('brand39', '') : '';
    return [shown(want) ? want : '', known(DF.cfg.THEME) ? DF.cfg.THEME : '', known(DF.cfg.BRAND) ? DF.cfg.BRAND : '', fallback()].find(known) || fallback();
  }
  function pickPartner(shell) {
    if (preview() && q('partner')) DF.store.set('partner39', q('partner') === 'none' ? '' : (B.tenants[q('partner')] ? q('partner') : ''));
    const want = preview() ? DF.store.get('partner39', '') : '';
    const id = [want, DF.cfg.PARTNER_THEME].find(x => x && B.tenants[x]); return id && id !== shell ? id : '';
  }
  function apply(id, partnerId) {
    const t = B.tenants[id]; if (!t) return null;
    const pid = partnerId === undefined ? pickPartner(id) : (B.tenants[partnerId] && partnerId !== id ? partnerId : ''), pt = pid ? B.tenants[pid] : null;
    DF.brand = Object.assign({ id }, t, { name: t.productName || t.appName, partner: pt ? { id: pid, name: pt.productName || pt.appName, logo: file(pid, pt.logoMark) } : null });
    const css = DF.$('#brand-css'); let swapped = false; if (css && !css.getAttribute('href').startsWith('themes/' + id + '/')) { css.setAttribute('href', 'themes/' + id + '/theme.css'); swapped = true; }
    document.title = DF.brand.name;
    const meta = DF.$('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', t.colors.theme);
    const logo = /\.svg$/.test(t.logoMark || '') ? file(id, t.logoMark) : 'themes/' + id + '/logo.svg';
    DF.$$('.brand-logo').forEach(img => { const full = img.hasAttribute('data-full') && t.logoFull; img.setAttribute('src', full ? file(id, t.logoFull) : logo); img.classList.toggle('full', !!full); });   // [data-full] logos use the stacked lockup when the brand has one
    const txt = { appName: DF.brand.name, shortName: t.shortName, company: t.company, loginTitle: t.login.title, loginSubtitle: t.login.subtitle, loginFooter: t.login.footer, tagline: t.tagline || '', kicker: t.kicker || '', connecting: t.connecting || 'Connecting…', connectingSub: t.connectingSub || '' };
    const nm = DF.$('#brand-name'); if (nm) nm.textContent = t.shortName;
    DF.$$('[data-brand]').forEach(el => { const v = txt[el.dataset.brand]; if (v !== undefined) el.textContent = v; });
    const badge = DF.$('#org-badge'), P = DF.brand.partner;      // hybrid: partner name + logo inside the org
    if (badge) { badge.hidden = !P; if (P) { DF.$('#org-logo').setAttribute('src', P.logo); DF.$('#org-name').textContent = P.name; } }
    DF.$$('[data-partner]').forEach(el => { el.hidden = !P; if (P) el.textContent = el.dataset.partner === 'line' ? 'For ' + P.name : P.name; });
    document.body.classList.toggle('has-partner', !!P);
    const inst = DF.$('#install-text'); if (inst) inst.textContent = 'Install ' + t.shortName + ' on your home screen';
    document.body.classList.toggle('demo', preview()); document.body.classList.toggle('has-hud', !!t.hud); splash(!!t.tagline);
    if (DF.sync && DF.sync.themeColors) DF.sync.themeColors((t.map || {}).pin);      // theme pack pin colours (map.pin.<STATUS>); the org's own Pin Studio choices still win
    const fire = () => { if (DF.bus && DF.bus.emit) DF.bus.emit('brand:change', DF.brand); };
    if (swapped && css) css.addEventListener('load', fire, { once: true }); else fire();      // wait for the new theme.css before anything reads its colours
    return DF.brand;
  }
  // splash: tagline + logo + "Connecting…" bar. Shown at launch (brands with a tagline), fades out once the page has loaded (min 0.9 s) — never blocks taps.
  const t0 = Date.now(); let splashDone = false;
  function splash(want) {
    const el = DF.$('#splash'); if (!el) return;
    if (!want || splashDone) { el.classList.remove('on', 'out'); return; }
    el.classList.add('on'); if (el.dataset.armed) return; el.dataset.armed = '1';
    const hide = () => setTimeout(() => { splashDone = true; el.classList.add('out'); setTimeout(() => el.classList.remove('on'), 400); }, Math.max(0, 900 - (Date.now() - t0)));
    if (document.readyState === 'complete') hide(); else window.addEventListener('load', hide);
  }
  function set(id) { if (!B.tenants[id]) return null; DF.store.set('brand39', id); return apply(id); }
  function setPartner(id) { DF.store.set('partner39', B.tenants[id] ? id : ''); return apply(DF.brand.id, B.tenants[id] ? id : ''); }
  function fromOrg(s) { if (!s) return null; const th = known(s.theme) ? s.theme : fallback(); return apply(th, s.partner_theme === undefined ? undefined : (known(s.partner_theme) ? s.partner_theme : '')); }   // org setting hook: unknown ids (including a retired doorway pack) fall back to the default
  const partnerList = () => Object.keys(B.tenants).filter(id => !B.tenants[id].hideFromSwitcher && id !== (DF.brand && DF.brand.id)).map(id => ({ id, name: B.tenants[id].productName || B.tenants[id].appName }));
  const list = () => Object.keys(B.tenants).filter(id => !B.tenants[id].hideFromSwitcher).map(id => ({ id, name: B.tenants[id].productName || B.tenants[id].appName }));
  DF.brandKit = { apply, set, setPartner, fromOrg, list, partnerList, pick, current: () => DF.brand };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => apply(pick())); else apply(pick());
})();
