// shared helpers for the piece-C specs (statuses / pins / door card, lasso bulk sheet, quick add): camera moves + reading pixels of a screenshot.
process.env.CA_REAL_TILES = process.env.CA_REAL_TILES || '0';   // stand-in tiles: no network flakes (real Esri tiles intermittently fail CORS)
process.env.CA_SHOTS = process.env.CA_SHOTS || '/workspace/ca-wt-door-screens';
const H = require('./harness.js');
const fly = (p, z, c) => p.evaluate(([z, c]) => new Promise(r => { const m = DF.map.instance; DF.map.moved = true; m.jumpTo({ center: c, zoom: z, bearing: 0, pitch: 0 }); m.triggerRepaint(); let n = 0; const w = () => (++n > 30 || (m.loaded() && !m.isMoving())) ? setTimeout(r, 150) : setTimeout(w, 100); setTimeout(w, 200); }), [z, c]);
// RGBA of a full-page screenshot at CSS-pixel points: decoded in a second page (canvas), so no PNG library is needed
async function pixels(page, pts) {
  const png = await page.screenshot(), q = await page.context().newPage();
  const out = await q.evaluate(async ([b64, pts]) => { const img = new Image(); await new Promise(res => { img.onload = res; img.src = 'data:image/png;base64,' + b64; });
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const k = img.width / 390;
    return pts.map(([x, y]) => Array.from(g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data)); }, [png.toString('base64'), pts]);
  await q.close(); return out;
}
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const near = (a, b, tol) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= (tol || 40));
module.exports = { H, fly, pixels, hex, near };
