// Canvassing App 3.2 — DoorGrid: the disposition area of the door card. A big colour grid for the five outcomes reps tap all day
// (Not Home, Not Interested, Go Back, Appointment Set, Fiber Slap!), then ONE "More outcomes" button that opens the rest GROUPED:
// No Contact · Pitched · Closed · Other (config GROUPS, never a flat list). Every button is the same `.dispo[data-code]` BottomCard already drives,
// so 1 tap = status + 5 s Undo + auto-advance is unchanged. Not Home ('NH') still counts up NH1 → NH2 → NH3 on its own.
(function () {
  'use strict';
  const DF = window.DF, $ = s => DF.$(s);
  const st = c => DF.sync.BY_CODE[c] || { label: c, short: c, icon: '?' };
  const cfgTop = () => DF.cfg.BUTTONS || DF.statusSet.TOP, cfgGroups = () => DF.cfg.GROUPS || DF.statusSet.GROUPS;
  const btn = (code, label, icon, cls) => '<button type="button" class="dispo big ' + cls + ' dispo-' + (code === 'NH' ? 'NH1' : code) + '" data-code="' + code + '"><i>' + DF.esc(icon) + '</i><span>' + DF.esc(label) + '</span></button>';
  function html() {
    const top = cfgTop().map(c => c === 'NH' ? btn('NH', 'Not Home', '?', 'top') : btn(c, st(c).label, st(c).icon, 'top')).join('');
    const groups = cfgGroups().filter(g => g.codes.some(c => DF.sync.BY_CODE[c]));
    const tabs = groups.map((g, i) => '<button type="button" class="grp-tab' + (i ? '' : ' on') + '" data-grp="' + DF.esc(g.key) + '" aria-pressed="' + (i ? 'false' : 'true') + '">' + DF.esc(g.label) + '<b>' + g.codes.filter(c => DF.sync.BY_CODE[c]).length + '</b></button>').join('');
    const items = groups.map((g, i) => '<div class="grp-items" data-grp="' + DF.esc(g.key) + '"' + (i ? ' hidden' : '') + '>' + g.codes.filter(c => DF.sync.BY_CODE[c]).map(c => btn(c, st(c).label, st(c).icon, 'small')).join('') + '</div>').join('');
    return '<div class="top5">' + top + '</div><button type="button" class="dispo big more-btn" id="more-btn" aria-expanded="false"><i>⋯</i><span>More outcomes</span></button>' +
      '<div class="more-row more-groups" id="more-row" hidden><div class="grp-tabs" role="tablist">' + tabs + '</div>' + items + '</div>';
  }
  function showGroup(key) {
    DF.$$('#more-row .grp-tab').forEach(b => { const on = b.dataset.grp === key; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    DF.$$('#more-row .grp-items').forEach(g => { g.hidden = g.dataset.grp !== key; });
  }
  function build(flip) {
    const menu = $('#lead-menu'); menu.classList.add('doorgrid'); menu.innerHTML = html();
    DF.$$('#lead-menu .dispo[data-code]').forEach(b => b.addEventListener('click', () => flip(b.dataset.code)));
    DF.$$('#more-row .grp-tab').forEach(b => b.addEventListener('click', () => showGroup(b.dataset.grp)));
    $('#more-btn').addEventListener('click', () => { const row = $('#more-row'); row.hidden = !row.hidden; $('#more-btn').setAttribute('aria-expanded', String(!row.hidden)); setTimeout(() => { const id = DF.card && DF.card.current(); if (id && DF.map.reveal) DF.map.reveal(id); }, 150); });   // the card grew: keep the door in view
  }
  DF.doorgrid = { build, showGroup, html, top: cfgTop, groups: cfgGroups };
})();
