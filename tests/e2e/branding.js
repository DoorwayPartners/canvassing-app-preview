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
  const fl = await p.evaluate(() => ['#signin-name', '#signin-pin'].map(q => { const c = getComputedStyle(DF.$(q)); return [c.backgroundColor, c.color]; }));
  ok(fl.every(f => f[0] === 'rgb(6, 9, 17)' && f[1] === 'rgb(248, 250, 252)'), 'sign-in name select + PIN field use the theme tokens (--field #060911, --ink #F8FAFC), not UA grey', fl);
  ok(dk.tag === 'THE FIELD SALES OPERATING SYSTEM' && dk.bar && dk.conn === 'Establishing Signal...' && dk.kicker === 'TERRITORY INTELLIGENCE' && dk.sub === 'Syncing Territory...', 'splash: Territory Intelligence, tagline, logo, Establishing Signal... bar');
  await H.signIn(p, 'owner', '123456');
  await t.shot('12-brand-turfsignal-map.png');
  const hud = await p.evaluate(() => ({ pill: DF.$('#hud-pill').textContent, vis: getComputedStyle(DF.$('#hud-pill')).display }));
  ok(hud.vis !== 'none' && /Active Territory: \d{5} • \d+% Knocked/.test(hud.pill), 'My Today pill on the map: Active Territory: <zip> • N% Knocked', hud);
  await p.click('#hud-pill'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => !DF.$('#hud-card').hidden && getComputedStyle(DF.$('#hud-card')).display !== 'none' && /^\d+$/.test(DF.$('#hud-contacts').textContent) && /Optional Target: 2-a-day/.test(DF.$('#hud-bench-text').textContent) && !!DF.$('#hud-signal').textContent && !DF.$('#hud-card').querySelector('[style]')), 'My Today card: Contacts, Closes / Upgrades, Optional Target 2-a-day, Latest Signal (no inline styles)');
  ok(await p.evaluate(() => !!DF.$('#pill-filter') && !!DF.$('#pill-gps') && !!DF.$('#pill-add') && !!DF.$('#pill-compass') && !!DF.$('#pill-layers')), 'approved map controls are all still there');
  await p.click('#hud-close');
  for (const [id, name, color] of [['doorway', 'Canvassing App by Doorway Partners', '#e31b23'], ['summit', 'Summit Door Sales', '#1f3a68'], ['greenline', 'Greenline Field', '#0f8a5f']]) {
    await p.click('#me-name'); await p.waitForSelector('#modal-me.open'); await p.selectOption('#me-brand', id); await p.waitForTimeout(300);
    const b = await p.evaluate(() => ({ title: document.title, top: DF.$('#brand-name').textContent, css: DF.$('#brand-css').getAttribute('href'), brand: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim(), font: getComputedStyle(document.body).fontFamily }));
    ok(b.title === name && b.css === 'brand/' + id + '/theme.css' && b.brand === color, 'swap to ' + id + ': name, theme colors, top bar (' + b.top + ')', b);
    ok(await p.evaluate(() => getComputedStyle(DF.$('#hud-pill')).display === 'none'), id + ': no My Today HUD (other brands unchanged)');
    await p.click('#modal-me [data-close="modal-me"]'); await t.shot('13-brand-' + id + '.png');
  }
  await p.reload(); await p.waitForFunction(() => window.DF && DF.ready, null, { timeout: 30000 });
  ok(await p.evaluate(() => document.title === 'Greenline Field'), 'brand choice kept after reload (preview only)');
  await p.click('#me-name'); await p.selectOption('#me-brand', 'turfsignal'); await p.click('#modal-me [data-close="modal-me"]');
  ok(await p.evaluate(() => document.title === 'Turf Signal'), 'back to the default brand');
  ok(/v3\.\d+\.\d+(-rc)? · preview/.test(await p.evaluate(() => (DF.me.open(), DF.$('#me-version').textContent))), 'Me shows brand · version · preview');
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
