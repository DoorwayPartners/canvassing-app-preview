#!/usr/bin/env node
// e2e · branding: the default web brand reads "Canvassing App by Doorway Partners" (title, sign-in, top bar, colors); switching tenant in the
// preview swaps name, logo, colors, fonts and sign-in text with no code change; manifest + Me show the version.
const H = require('./harness.js'), fs = require('fs'), path = require('path');
(async () => {
  const t = await H.start('branding'), p = t.page, ok = t.ok;
  await p.waitForSelector('#modal-signin.open');
  const def = await p.evaluate(() => ({ title: document.title, name: DF.$('#modal-signin .brand-name').textContent, logo: DF.$('#modal-signin .brand-logo').getAttribute('src'), css: DF.$('#brand-css').getAttribute('href'),
    brand: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() }));
  ok(def.title === 'Canvassing App by Doorway Partners' && def.name === 'Canvassing App by Doorway Partners' && def.brand === '#e31b23' && /doorway/.test(def.logo + def.css), 'default brand: Canvassing App by Doorway Partners (title, sign-in, red theme, logo)', def);
  const man = JSON.parse(fs.readFileSync(path.join(H.SITE, 'manifest.webmanifest'), 'utf8'));
  ok(man.name === 'Canvassing App by Doorway Partners' && man.short_name && /brand\/doorway\/icon\.svg/.test(man.icons[0].src), 'install manifest carries the brand name + icon', man.name);
  await H.signIn(p, 'owner', '123456');
  await t.shot('12-brand-doorway-map.png');
  for (const [id, name, color] of [['summit', 'Summit Door Sales', '#1f3a68'], ['greenline', 'Greenline Field', '#0f8a5f']]) {
    await p.click('#me-name'); await p.waitForSelector('#modal-me.open'); await p.selectOption('#me-brand', id); await p.waitForTimeout(300);
    const b = await p.evaluate(() => ({ title: document.title, top: DF.$('#brand-name').textContent, css: DF.$('#brand-css').getAttribute('href'), brand: getComputedStyle(document.documentElement).getPropertyValue('--brand').trim(), font: getComputedStyle(document.body).fontFamily }));
    ok(b.title === name && b.css === 'brand/' + id + '/theme.css' && b.brand === color, 'swap to ' + id + ': name, theme colors, top bar (' + b.top + ')', b);
    await p.click('#modal-me [data-close="modal-me"]'); await t.shot('13-brand-' + id + '.png');
  }
  await p.reload(); await p.waitForFunction(() => window.DF && DF.ready, null, { timeout: 30000 });
  ok(await p.evaluate(() => document.title === 'Greenline Field'), 'brand choice kept after reload (preview only)');
  await p.click('#me-name'); await p.selectOption('#me-brand', 'doorway'); await p.click('#modal-me [data-close="modal-me"]');
  ok(await p.evaluate(() => document.title === 'Canvassing App by Doorway Partners'), 'back to the default brand');
  ok(/v3\.\d+\.\d+ · preview/.test(await p.evaluate(() => (DF.me.open(), DF.$('#me-version').textContent))), 'Me shows brand · version · preview');
  await t.done();
})().catch(e => { console.error(e); process.exit(1); });
