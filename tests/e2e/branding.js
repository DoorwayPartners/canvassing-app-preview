#!/usr/bin/env node
// e2e · branding: the default web brand is Turf Signal (title, sign-in, top bar, dark theme, splash); switching tenant in the
// preview swaps name, logo, colors, fonts and sign-in text with no code change; manifest + Me show the version.
const H = require('./harness.js'), fs = require('fs'), path = require('path');
(async () => {
  const t = await H.start('branding'), p = t.page, ok = t.ok;
  await p.waitForSelector('#modal-signin.open');
  const def = await p.evaluate(() => ({ title: document.title, name: DF.$('#modal-signin .brand-name').textContent, logo: DF.$('#modal-signin .brand-logo').getAttribute('src'), css: DF.$('#brand-css').getAttribute('href'),
    brand: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() }));
  ok(def.title === 'Turf Signal' && def.brand.toLowerCase() === '#ff6b1a' && /turfsignal/.test(def.logo + def.css) && /logo-stacked/.test(def.logo), 'default brand: Turf Signal (title, sign-in, orange theme, stacked logo)', def);
  const man = JSON.parse(fs.readFileSync(path.join(H.SITE, 'manifest.webmanifest'), 'utf8'));
  ok(man.name === 'TurfSignal — Field Sales OS' && man.short_name === 'TurfSignal' && man.theme_color === '#090d16' && man.icons.some(i => i.purpose === 'maskable' && i.sizes === '512x512') && man.icons.some(i => i.sizes === '192x192'), 'install manifest: Turf Signal, dark theme colour, 192 + 512 + maskable icons', man.icons.map(i => i.src));
  const dk = await p.evaluate(() => ({ scheme: getComputedStyle(document.documentElement).colorScheme, bg: getComputedStyle(document.body).backgroundColor, sheet: getComputedStyle(DF.$('#signin-form')).backgroundColor, orange: getComputedStyle(document.documentElement).getPropertyValue('--ts-orange').trim(), fonts: document.fonts.check('700 16px "Space Grotesk"') && document.fonts.check('400 16px Inter'), tag: DF.$('.splash-tag').textContent, bar: !!DF.$('.splash-bar span'), conn: DF.$('.splash-msg').textContent, kicker: DF.$('.splash-kicker').textContent, sub: DF.$('.splash-sub').textContent }));
  ok(dk.scheme === 'dark' && dk.bg === 'rgb(9, 13, 22)' && dk.sheet === 'rgb(17, 24, 39)' && dk.orange === '#FF6B1A', 'dark theme through the CSS variables (page #090D16, sheet #111827, --ts-orange #FF6B1A)', dk);
  // v3.9.1 regression: a phone that saved the Doorway look in v3.8 (df.brand = doorway) must still get Turf Signal; no old branding on ANY screen
  ok(await p.evaluate(() => !DF.brandKit.list().some(b => b.id === 'doorway') && DF.brandKit.list().length === 4 && DF.brandKit.list().some(b => b.id === 'partner-demo')), 'theme picker offers Turf Signal, Summit, Greenline and the sample partner-demo only (the old Doorway look is not offered)');
  const OLDRE = '(Canvassing App by|Who.s knocking|Doorway Partners|themes/doorway|e31b23)';
  const oldBrand = () => p.evaluate(re => { const R = new RegExp(re, 'i'), bad = [], skip = el => el.closest('#me-brand, script, style, noscript');
    document.querySelectorAll('body *').forEach(el => { if (skip(el)) return; ['src', 'href', 'content', 'alt', 'aria-label', 'title'].forEach(a => { const v = el.getAttribute && el.getAttribute(a); if (v && R.test(v)) bad.push(el.tagName + '[' + a + ']=' + v); });
      Array.from(el.childNodes).forEach(n => { if (n.nodeType === 3 && R.test(n.textContent)) bad.push(el.tagName + ': ' + n.textContent.trim().slice(0, 60)); }); });
    if (R.test(document.title)) bad.push('title ' + document.title); return bad; }, OLDRE);
  await p.evaluate(() => localStorage.setItem('df.brand', 'doorway')); await p.reload(); await p.waitForSelector('#modal-signin.open'); await p.waitForTimeout(500);
  const stale = await p.evaluate(() => ({ title: document.title, logo: DF.$('#signin-form .brand-logo').getAttribute('src'), h: DF.$('#signin-title').textContent, name: DF.$('#signin-form .brand-name').textContent, foot: DF.$('#signin-form .signin-foot').textContent, btn: getComputedStyle(DF.$('#signin-form button[type=submit]')).backgroundColor, btnInk: getComputedStyle(DF.$('#signin-form button[type=submit]')).color, bg: getComputedStyle(DF.$('#signin-form')).backgroundColor }));
  ok(stale.title === 'Turf Signal' && /turfsignal\/logo-stacked/.test(stale.logo) && stale.h === 'Welcome back' && stale.name === 'Turf Signal' && /^Turf Signal/.test(stale.foot) && stale.btn === 'rgb(255, 107, 26)' && stale.btnInk === 'rgb(9, 13, 22)' && stale.bg === 'rgb(17, 24, 39)', 'sign-in with a stale saved Doorway look: Turf Signal logo, dark sheet, orange button + navy text, Turf Signal footer', stale);
  let bad = await oldBrand(); ok(!bad.length, 'no old branding on the PIN sign-in screen (offline demo)', bad);
  const fl = await p.evaluate(() => ['#signin-name', '#signin-pin'].map(q => { const c = getComputedStyle(DF.$(q)); return [c.backgroundColor, c.color]; }));
  ok(fl.every(f => f[0] === 'rgb(6, 9, 17)' && f[1] === 'rgb(248, 250, 252)'), 'sign-in name select + PIN field use the theme tokens (--field #060911, --ink #F8FAFC), not UA grey', fl);
  ok(dk.tag === 'THE FIELD SALES OPERATING SYSTEM' && dk.bar && dk.conn === 'Establishing Signal...' && dk.kicker === 'TERRITORY INTELLIGENCE' && dk.sub === 'Syncing Territory...', 'splash: Territory Intelligence, tagline, logo, Establishing Signal... bar');
  await H.signIn(p, 'owner', '123456');
  for (const tab of ['map', 'list', 'board', 'admin']) { await p.click('.tab[data-tab="' + tab + '"]'); await p.waitForTimeout(250); bad = await oldBrand(); ok(!bad.length, 'no old branding on the ' + tab + ' screen', bad); }
  await p.click('.tab[data-tab="map"]'); await p.waitForTimeout(250);
  await p.click('#me-name'); await p.waitForSelector('#modal-me.open'); bad = await oldBrand(); ok(!bad.length, 'no old branding in the Me sheet', bad); await p.click('#modal-me [data-close="modal-me"]');
  await t.shot('12-brand-turfsignal-map.png');
  const hud = await p.evaluate(() => ({ pill: DF.$('#hud-pill').textContent, vis: getComputedStyle(DF.$('#hud-pill')).display }));
  ok(hud.vis !== 'none' && /Active Territory: \d{5} • \d+% Knocked/.test(hud.pill), 'My Today pill on the map: Active Territory: <zip> • N% Knocked', hud);
  await p.click('#hud-pill'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => !DF.$('#hud-card').hidden && getComputedStyle(DF.$('#hud-card')).display !== 'none' && /^\d+$/.test(DF.$('#hud-contacts').textContent) && /Optional Target: 2-a-day/.test(DF.$('#hud-bench-text').textContent) && !!DF.$('#hud-signal').textContent && !DF.$('#hud-card').querySelector('[style]')), 'My Today card: Contacts, Closes / Upgrades, Optional Target 2-a-day, Latest Signal (no inline styles)');
  ok(await p.evaluate(() => !!DF.$('#pill-filter') && !!DF.$('#pill-gps') && !!DF.$('#pill-add') && !!DF.$('#pill-compass') && !!DF.$('#pill-layers')), 'approved map controls are all still there');
  await p.click('#hud-close');
  for (const [id, name, color] of [['summit', 'Summit Door Sales', '#1f3a68'], ['greenline', 'Greenline Field', '#0f8a5f']]) {
    await p.click('#me-name'); await p.waitForSelector('#modal-me.open'); await p.selectOption('#me-brand', id); await p.waitForTimeout(300);
    const b = await p.evaluate(() => ({ title: document.title, top: DF.$('#brand-name').textContent, css: DF.$('#brand-css').getAttribute('href'), brand: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim(), font: getComputedStyle(document.body).fontFamily }));
    ok(b.title === name && b.css === 'themes/' + id + '/theme.css' && b.brand === color, 'swap to ' + id + ': name, theme colors, top bar (' + b.top + ')', b);
    ok(await p.evaluate(() => getComputedStyle(DF.$('#hud-pill')).display === 'none'), id + ': no My Today HUD (other brands unchanged)');
    await p.click('#modal-me [data-close="modal-me"]'); await t.shot('13-brand-' + id + '.png');
  }
  await p.reload(); await p.waitForFunction(() => window.DF && DF.ready, null, { timeout: 30000 });
  ok(await p.evaluate(() => document.title === 'Greenline Field'), 'brand choice kept after reload (preview only)');
  await p.click('#me-name'); await p.selectOption('#me-brand', 'turfsignal'); await p.click('#modal-me [data-close="modal-me"]');
  ok(await p.evaluate(() => document.title === 'Turf Signal'), 'back to the default brand');
  // v3.9.1: theme-pack map tokens, the sample partner pack, hybrid mode and the ?theme= / ?partner= selectors
  const mapTok = () => p.evaluate(() => ({ cl: getComputedStyle(document.documentElement).getPropertyValue('--map-cluster').trim(), brand: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim(), orange: getComputedStyle(document.documentElement).getPropertyValue('--ts-orange').trim(), ni: DF.sync.BY_CODE.NI.color, nw: DF.sync.BY_CODE.NEW.color, wrl: DF.sync.BY_CODE.WRL.color }));
  let mt = await mapTok();
  ok(mt.cl.toLowerCase() === '#ff6b1a' && mt.cl === mt.orange && mt.ni === '#e53935' && mt.nw === '#58C322' && mt.wrl === '#8b0000', 'Turf Signal: cluster bubbles = orange token (--map-cluster), pin status colours = approved KIM-34 values', mt);
  await p.click('#me-name'); await p.waitForSelector('#modal-me.open'); await p.selectOption('#me-brand', 'partner-demo'); await p.waitForTimeout(400); mt = await mapTok();
  ok(mt.cl.toLowerCase() === '#22c55e' && mt.nw.toLowerCase() === '#34d399' && mt.ni === '#e53935', 'partner-demo: cluster colour + a pin colour follow the pack; the other pins keep their colours', mt);
  await p.click('#modal-me [data-close="modal-me"]');
  await p.click('#me-name'); await p.waitForSelector('#modal-me.open'); await p.selectOption('#me-brand', 'turfsignal'); await p.waitForTimeout(400); mt = await mapTok();
  ok(mt.cl.toLowerCase() === '#ff6b1a' && mt.nw === '#58C322', 'switching back restores the Turf Signal map colours', mt);
  await p.selectOption('#me-partner', 'partner-demo'); await p.waitForTimeout(300); await p.click('#modal-me [data-close="modal-me"]');
  const hy = await p.evaluate(() => ({ badge: !DF.$('#org-badge').hidden, name: DF.$('#org-name').textContent, shell: DF.brand.id, brand: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim().toLowerCase(), title: document.title }));
  ok(hy.badge && /Ridgeline/.test(hy.name) && hy.shell === 'turfsignal' && hy.brand === '#ff6b1a', 'hybrid: Turf Signal shell + partner name/logo in the org badge', hy);
  await p.goto(t.base + '?theme=partner-demo&partner=none'); await p.waitForFunction(() => window.DF && DF.ready, null, { timeout: 30000 });
  ok(await p.evaluate(() => DF.brand.id === 'partner-demo' && document.title === 'Ridgeline Field'), '?theme=partner-demo selects the sample partner pack');
  await p.goto(t.base + '?theme=default&partner=none'); await p.waitForFunction(() => window.DF && DF.ready, null, { timeout: 30000 });
  ok(await p.evaluate(() => DF.brand.id === 'turfsignal' && !DF.brand.partner), '?theme=default&partner=none returns to Turf Signal');
  await p.goto(t.base + '?theme=doorway'); await p.waitForFunction(() => window.DF && DF.ready && DF.brand, null, { timeout: 30000 });
  ok(await p.evaluate(() => DF.brand.id === 'turfsignal' && document.title === 'Turf Signal' && !/themes\/doorway\//.test(DF.$('#brand-css').getAttribute('href'))), '?theme=doorway is ignored and falls back to the default Turf Signal pack', await p.evaluate(() => ({ id: DF.brand.id, title: document.title, css: DF.$('#brand-css').getAttribute('href') })));
  const org = await p.evaluate(() => { DF.brandKit.fromOrg({ theme: 'doorway', partner_theme: 'doorway' }); return { id: DF.brand.id, partner: DF.brand.partner && DF.brand.partner.id, css: DF.$('#brand-css').getAttribute('href') }; });
  ok(org.id === 'turfsignal' && !org.partner && !/themes\/doorway\//.test(org.css || ''), 'org settings that still name the retired doorway pack fall back to the default', org);
  ok(/v3\.\d+\.\d+(-rc)? · preview/.test(await p.evaluate(() => (DF.me.open(), DF.$('#me-version').textContent))), 'Me shows brand · version · preview');
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
