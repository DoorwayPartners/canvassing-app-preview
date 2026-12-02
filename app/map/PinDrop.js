// Canvassing App 3.3 — PinDrop: centre-anchor + hit-testing. PinStudio.js draws the pin (25 px disc + 2 px ring + 1 px hairline).
// Zoom scaling comes from DF.map.PIN_STOPS (z17–19 sized to SalesRabbit close-zoom frames). The circle CENTRE is the house.
(function () {
  'use strict';
  const DF = window.DF;
  if (!DF || !DF.pins) return;
  const BOX = DF.pins.BOX || 44, CX = BOX / 2, CY = BOX / 2, DISC = 25, RING = 2, HAIR = 1, RADIUS = DISC / 2 + RING + HAIR;
  function scaleAt(z) {
    const st = (DF.map && DF.map.PIN_STOPS) || [[12, 0.42], [15, 0.46], [16, 0.80], [17, 1.36], [18, 1.36], [19, 1.36]];
    if (z <= st[0][0]) return st[0][1]; if (z >= st[st.length - 1][0]) return st[st.length - 1][1];
    for (let i = 1; i < st.length; i++) if (z <= st[i][0]) { const a = st[i - 1], b = st[i], t = (z - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t; }
    return 1;
  }
  const radiusAt = z => RADIUS * scaleAt(z);
  const headDy = () => 0;
  const dist = (pt, c) => Math.hypot(c.x - pt.x, c.y - pt.y);
  DF.pins.RADIUS = RADIUS;
  DF.pindrop = { W: BOX, H: BOX, CX, CY, R: RADIUS, RADIUS, DISC, RING, HAIR, TIP: CY, HEAD_DY: 0,
    image: DF.pins.pinImage, url: DF.pins.pinUrl, canvas: DF.pins.pinCanvas,
    scaleAt, radiusAt, headDy, dist, ANCHOR: 'center', SHAPE: 'circle' };
})();
