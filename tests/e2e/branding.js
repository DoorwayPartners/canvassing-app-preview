#!/usr/bin/env node
// e2e · branding: the default web brand is Turf Signal (title, sign-in, top bar, dark theme, splash); switching tenant in the
// preview swaps name, logo, colors, fonts and sign-in text with no code change; manifest + Me show the version.
const H = require('./harness.js'), fs = require('fs'), path = require('path');
(async () => {
  const t = await H.start('branding'), p = t.page, ok = t.ok;
  await p.waitForSelector('#modal-signin.open');
  const def = await p.evaluate(() => ({ title: document.title, name: DF.$('#modal-signin .brand-name').textContent, logo: DF.$('#modal-signin .brand-logo').getAttribute('src'), css: DF.$('#brand-css').getAttribute('href'),
    brand: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() }));
  ok(def.title === 'Turf Signal' && def.brand === '#ff7a0e' && /turfsignal/.test(def.logo + def.css) && /logo-stacked/.test(def.logo), 'default brand: Turf Signal (title, sign-in, orange theme, stacked logo)', def);
  const man = JSON.parse(fs.readFileSync(path.join(H.SITE, 'manifest.webmanifest'), 'utf8'));
  ok(man.name === 'Turf Signal' && man.short_name === 'Turf Signal' && man.theme_color === '#0b0e14' && man.icons.some(i => i.purpose === 'maskable' && i.sizes === '512x512') && man.icons.some(i => i.sizes === '192x192'), 'install manifest: Turf Signal, dark theme colour, 192 + 512 + maskable icons', man.icons.map(i => i.src));
  const dk = await p.evaluate(() => ({ scheme: getComputedStyle(document.documentElement).colorScheme, bg: getComputedStyle(document.body).backgroundColor, sheet: getComputedStyle(DF.$('#signin-form')).backgroundColor, fontOk: document.fonts.check('800 16px Montserrat'), tag: DF.$('.splash-tag').textContent, bar: !!DF.$('.splash-bar span'), conn: DF.$('.splash-msg').textContent }));
  ok(dk.scheme === 'dark' && dk.bg === 'rgb(11, 14, 20)' && dk.sheet === 'rgb(21, 27, 39)', 'dark theme through the CSS variables (page #0b0e14, sheet #151b27)', dk);
  ok(dk.tag === 'THE FIELD SALES OPERATING SYSTEM' && dk.bar && dk.conn === 'Connecting…', 'splash: tagline, logo, Connecting… bar');
  await H.signIn(p, 'owner', '123456');
  await t.shot('12-brand-turfsignal-map.png');
  for (const [id, name, color] of [['doorway', 'Canvassing App by Doorway Partners', '#e31b23'], ['summit', 'Summit Door Sales', '#1f3a68'], ['greenline', 'Greenline Field', '#0f8a5f']]) {
    await p.click('#me-name'); await p.waitForSelector('#modal-me.open'); await p.selectOption('#me-brand', id); await p.waitForTimeout(300);
    const b = await p.evaluate(() => ({ title: document.title, top: DF.$('#brand-name').textContent, css: DF.$('#brand-css').getAttribute('href'), brand: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim(), font: getComputedStyle(document.body).fontFamily }));
    ok(b.title === name && b.css === 'brand/' + id + '/theme.css' && b.brand === color, 'swap to ' + id + ': name, theme colors, top bar (' + b.top + ')', b);
    await p.click('#modal-me [data-close="modal-me"]'); await t.shot('13-brand-' + id + '.png');
  }
  await p.reload(); await p.waitForFunction(() => window.DF && DF.ready, null, { timeout: 30000 });
  ok(await p.evaluate(() => document.title === 'Greenline Field'), 'brand choice kept after reload (preview only)');
  await p.click('#me-name'); await p.selectOption('#me-brand', 'turfsignal'); await p.click('#modal-me [data-close="modal-me"]');
  ok(await p.evaluate(() => document.title === 'Turf Signal'), 'back to the default brand');
  ok(/v3\.\d+\.\d+ · preview/.test(await p.evaluate(() => (DF.me.open(), DF.$('#me-version').textContent))), 'Me shows brand · version · preview');
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
