// Canvassing App 3.2 — PinDrop: teardrop map pins. A rounded head with a white status icon, ending in a point. The point (the tip) is the house:
// the layer anchors at the BOTTOM of the image, so the tip sits exactly on the rooftop coordinate at every zoom. Outer ring = rep colour (managers) or white,
// same as before; "ring" statuses (Customer) keep the white centre + coloured ring. Canvas only: no fonts, no inline styles. Also adds the icons the new statuses need.
(function () {
  'use strict';
  const DF = window.DF;
  const W = 40, H = 52, CX = W / 2, CY = 19, R = 16, TIP = H - 1;     // css px at scale 1 (drawn at 2x); the tip is the last pixel row
  const HEAD_DY = TIP - CY;                                           // tip → head centre, css px at scale 1
  // 24-unit icon paths for the statuses the first icon set did not have (same style as PinStudio.ICONS)
  const NEW_ICONS = {
    '📱': { name: 'Mobile phone', d: 'M8.5 3.5h7a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19V5a1.5 1.5 0 0 1 1.5-1.5z M10.5 18h3' },
    '⚑': { name: 'Flag', d: 'M6.5 20.5v-16 M6.5 5h11l-2.3 3.6 2.3 3.6h-11' },
    '⊘': { name: 'Not allowed', d: 'M12 3.5a8.5 8.5 0 1 0 .01 0 M6 6l12 12' }
  };
  if (DF.pins && DF.pins.ICONS) Object.keys(NEW_ICONS).forEach(k => { if (!DF.pins.ICONS[k]) DF.pins.ICONS[k] = NEW_ICONS[k]; });
  const ICONS = () => (DF.pins && DF.pins.ICONS) || NEW_ICONS;
  const paths = {};
  const path = ch => paths[ch] || (paths[ch] = new Path2D(ICONS()[ch].d));

  // the teardrop outline: a circle of radius r around (CX, CY) whose two tangents meet at the tip
  function drop(x, r) {
    const a = Math.acos(r / (TIP - CY));
    x.beginPath(); x.moveTo(CX, TIP); x.lineTo(CX + r * Math.sin(a), CY + r * Math.cos(a));
    x.arc(CX, CY, r, Math.PI / 2 - a, Math.PI / 2 + a, true); x.closePath();
  }
  function glyph(x, ch, color) {
    const G = 15;
    if (ICONS()[ch]) {
      x.save(); x.translate(CX - G / 2, CY - G / 2); x.scale(G / 24, G / 24); x.lineWidth = 2.5; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = x.fillStyle = color;
      if (ICONS()[ch].fill) x.fill(path(ch)); else x.stroke(path(ch)); x.restore();
    } else { x.fillStyle = color; x.font = '700 ' + (String(ch).length > 1 ? 12 : 15) + 'px Arial, Helvetica, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(ch || ''), CX, CY + 1); }
  }
  function dropCanvas(s, ring) {
    const cv = document.createElement('canvas'); cv.width = W * 2; cv.height = H * 2;
    const x = cv.getContext('2d'); x.scale(2, 2);
    x.save(); x.shadowColor = 'rgba(0,0,0,0.35)'; x.shadowBlur = 5; x.shadowOffsetY = 1; drop(x, R); x.fillStyle = 'rgba(15,23,42,0.55)'; x.fill(); x.restore();   // hairline + soft shadow
    drop(x, R - 1); x.fillStyle = ring || '#ffffff'; x.fill();                                                                                                 // rep ring (white for agents)
    x.beginPath(); x.arc(CX, CY, R - 4.5, 0, Math.PI * 2);
    if (s.ring) { x.fillStyle = '#ffffff'; x.fill(); x.beginPath(); x.arc(CX, CY, R - 6, 0, Math.PI * 2); x.lineWidth = 3; x.strokeStyle = s.color; x.stroke(); glyph(x, s.icon, s.color); }
    else { x.fillStyle = s.color; x.fill(); glyph(x, s.icon, '#ffffff'); }
    return cv;
  }
  const dropImage = (s, ring) => dropCanvas(s, ring).getContext('2d').getImageData(0, 0, W * 2, H * 2);
  const urls = {};
  const dropUrl = (s, ring) => { const k = [s.icon, s.color, s.ring ? 1 : 0, ring].join('|'); return urls[k] || (urls[k] = dropCanvas(s, ring).toDataURL()); };

  // pin scale by zoom (same stops as the map layer) → where the head is on screen; used for tap hit-testing
  function scaleAt(z) {
    const st = (DF.map && DF.map.PIN_STOPS) || [[12, 0.42], [19, 1]];
    if (z <= st[0][0]) return st[0][1]; if (z >= st[st.length - 1][0]) return st[st.length - 1][1];
    for (let i = 1; i < st.length; i++) if (z <= st[i][0]) { const a = st[i - 1], b = st[i], t = (z - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t; }
    return 1;
  }
  const headDy = z => HEAD_DY * scaleAt(z);
  // distance from a finger to the pin body (the line from the tip up to the head centre), plus a tie-break toward the nearer tip
  function dist(pt, tip, z) {
    const dy = headDy(z), t = Math.max(0, Math.min(1, (tip.y - pt.y) / (dy || 1))), cy = tip.y - dy * t;
    return Math.hypot(tip.x - pt.x, cy - pt.y) + 0.25 * Math.hypot(tip.x - pt.x, tip.y - pt.y);   // + a little for the tip: when two pins' bodies overlap, the nearer rooftop wins
  }

  if (DF.pins) Object.assign(DF.pins, { pinImage: dropImage, pinUrl: dropUrl, pinCanvas: dropCanvas });   // map, Team › Pins and the pin studio all draw teardrops now
  DF.pindrop = { W, H, TIP, HEAD_DY, image: dropImage, url: dropUrl, canvas: dropCanvas, scaleAt, headDy, dist, ANCHOR: 'bottom' };
})();
