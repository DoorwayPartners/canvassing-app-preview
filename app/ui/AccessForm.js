// Canvassing App 3.7 — AccessForm: builds a settings form from the server's setting_defs (so a new setting shows up with NO app change) and reads it back.
// Used by Settings > Access (owner) and Settings > Platform (Doorway). Uses existing classes only (toggle-row, muted, small): no inline styles.
(function () {
  'use strict';
  const DF = window.DF, ROLES = [['rep', 'Rep'], ['manager', 'Manager']];

  // defs: [{key,label,help,kind,min_val,max_val,owner_editable}], values: { key: value }, opts.all = include platform-only keys (platform view)
  function build(box, defs, values, opts) {
    opts = opts || {};
    box.innerHTML = defs.filter(d => opts.all || d.owner_editable).map(d => {
      const v = values[d.key], k = DF.esc(d.key), help = '<p class="muted small">' + DF.esc(d.help || '') + '</p>';
      if (d.kind === 'bool') return '<label class="toggle-row"><input type="checkbox" data-key="' + k + '" data-kind="bool"' + (v ? ' checked' : '') + '><span>' + DF.esc(d.label) + '</span></label>' + help;
      if (d.kind === 'roles') return '<div class="toggle-row ac-roles" data-key="' + k + '" data-kind="roles"><span>' + DF.esc(d.label) + '</span>' + ROLES.map(r => '<label><input type="checkbox" value="' + r[0] + '"' + ((v || []).includes(r[0]) ? ' checked' : '') + '> ' + r[1] + '</label>').join('') + '</div>' + help;
      return '<label class="ac-num"><span>' + DF.esc(d.label) + '</span><input type="number" inputmode="numeric" data-key="' + k + '" data-kind="int" min="' + (d.min_val == null ? '' : d.min_val) + '" max="' + (d.max_val == null ? '' : d.max_val) + '" value="' + (v == null ? '' : DF.esc(String(v))) + '"></label>' + help;
    }).join('');
  }
  // → { key: value } for every control in the form
  function read(box) {
    const out = {};
    DF.$$('[data-key]', box).forEach(el => {
      const k = el.dataset.key, kind = el.dataset.kind;
      if (kind === 'bool') out[k] = el.checked;
      else if (kind === 'roles') out[k] = DF.$$('input:checked', el).map(i => i.value);
      else if (el.value !== '') out[k] = Number(el.value);
    });
    return out;
  }
  DF.accessForm = { build, read };
})();
