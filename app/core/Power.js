// Canvassing App — Power: no work while the screen is hidden (no rAF / interval callbacks, map frames cancelled). After 10s of map idle, pause the location pulse and other CSS animations.
(function () {
  'use strict';
  const DF = window.DF;
  const IDLE_MS = 10000;
  const stats = { rafFired: 0, ivFired: 0 };
  let hidden = false, idleT = 0, rafOk = true;
  const origRaf = window.requestAnimationFrame.bind(window);
  const origCancel = window.cancelAnimationFrame.bind(window);
  const origIv = window.setInterval.bind(window);
  const pending = new Set();

  window.requestAnimationFrame = function (cb) {
    if (!rafOk) return 0;
    const id = origRaf(function (t) {
      pending.delete(id);
      if (!rafOk) return;
      stats.rafFired++;
      cb(t);
    });
    pending.add(id);
    return id;
  };
  window.cancelAnimationFrame = function (id) { pending.delete(id); return origCancel(id); };
  window.setInterval = function (cb, ms) {
    return origIv(function () {
      if (!rafOk) return;
      stats.ivFired++;
      cb();
    }, ms);
  };

  function setHidden(on) {
    hidden = on;
    rafOk = !on;
    document.documentElement.classList.toggle('df-hidden', on);
    if (on) {
      pending.forEach(function (id) { origCancel(id); });
      pending.clear();
      const m = DF.map && DF.map.instance;
      if (m && m.stop) m.stop();
    } else if (DF.map && DF.map.instance && DF.map.instance.triggerRepaint) DF.map.instance.triggerRepaint();
    DF.bus.emit('power:hidden', on);
  }
  function setIdle(on) { document.documentElement.classList.toggle('df-idle', on); }
  function bump() {
    setIdle(false);
    clearTimeout(idleT);
    idleT = setTimeout(function () { setIdle(true); }, IDLE_MS);
  }
  function onVis() {
    if (document.visibilityState === 'hidden') { clearTimeout(idleT); setIdle(true); setHidden(true); }
    else { setHidden(false); bump(); }
  }
  function init() {
    const m = DF.map && DF.map.instance;
    if (m) m.on('movestart', function () { setIdle(false); clearTimeout(idleT); });
    DF.bus.on('map:idle', bump);
    bump();
  }
  document.addEventListener('visibilitychange', onVis);
  DF.power = { init: init, stats: stats, hidden: function () { return hidden; }, idleMs: IDLE_MS };
})();
