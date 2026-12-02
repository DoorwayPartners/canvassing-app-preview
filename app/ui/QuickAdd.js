// Canvassing App 3.2 — QuickAdd: the "+" button. Tap it, a crosshair shows the middle of the map; move the map until the crosshair is on the house, tap
// "Drop pin here". The door is created at the crosshair through MapTools.createPinAt (same path as the long-press wheel): reverse-geocoded address, active
// list, the door card opens on it. Works for reps and managers.
(function () {
  'use strict';
  const DF = window.DF, $ = s => DF.$(s);
  let on = false;
  const set = v => { on = !!v; $('#xhair').hidden = !on; $('#xhair-bar').hidden = !on; $('#pill-add').classList.toggle('active', on); $('#pill-add').setAttribute('aria-pressed', String(on)); if (on) { DF.bus.emit('map:blank'); DF.toast('Move the map: the crosshair centre is the house'); } };
  async function drop() {
    if (!on || !DF.map.instance) return null;
    const c = DF.map.instance.getCenter(); $('#xhair-drop').disabled = true; $('#xhair-drop').textContent = 'Finding address…';
    try { const id = await DF.tools.createPinAt({ lat: c.lat, lng: c.lng }, 'NEW', '', 'crosshair'); if (id) set(false); return id; }
    finally { $('#xhair-drop').disabled = false; $('#xhair-drop').textContent = 'Drop pin here'; }
  }
  function init() {
    $('#pill-add').addEventListener('click', () => set(!on));
    $('#xhair-drop').addEventListener('click', drop); $('#xhair-cancel').addEventListener('click', () => set(false));
    DF.bus.on('tab:changed', t => { if (t !== 'map' && on) set(false); });
  }
  DF.quickadd = { init, drop, set, active: () => on };
})();
