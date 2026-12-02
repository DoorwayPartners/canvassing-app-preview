// Canvassing App 3.2 — TopTabs: a Map | List switch at the top of both screens (the bottom bar still has every tab). Same state as the bottom bar: DF.showTab.
(function () {
  'use strict';
  const DF = window.DF;
  const html = '<button type="button" data-top="map">Map</button><button type="button" data-top="list">List</button>';
  function init() {
    const hosts = [DF.$('#view-list .viewhead')].filter(Boolean);   // map chrome stays clear: Map / List already live in the bottom nav
    hosts.forEach(h => { const s = document.createElement('div'); s.className = 'seg top-seg in-list'; s.setAttribute('role', 'tablist'); s.setAttribute('aria-label', 'Map or List'); s.innerHTML = html; h.appendChild(s); });
    DF.$$('.top-seg button').forEach(b => b.addEventListener('click', () => DF.showTab(b.dataset.top)));
    DF.bus.on('tab:changed', paint); paint(DF.currentTab || 'map');
  }
  function paint(tab) { DF.$$('.top-seg button').forEach(b => { const on = b.dataset.top === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }); }
  DF.toptabs = { init, paint };
})();
