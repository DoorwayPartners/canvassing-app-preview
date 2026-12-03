// Canvassing App — Access campaign picker for invites (pure helpers, no DOM).
// A scoped manager may only grant campaigns in their own profiles.campaigns list.
// '*' is sent only when the caller is an owner or already has '*'.
(function () {
  'use strict';
  const DF = window.DF; if (!DF) return;
  const list = v => Array.isArray(v) ? v.map(String).filter(Boolean) : [];
  const canStar = (role, mine) => String(role || '').toLowerCase() === 'owner' || list(mine).includes('*');
  const options = (role, mine, org) => canStar(role, mine) ? list(org).filter(c => c !== '*') : list(mine).filter(c => c !== '*');
  const payload = (role, mine, selected, allChecked) => {
    if (canStar(role, mine) && (allChecked || !list(selected).length)) return ['*'];
    const allow = canStar(role, mine) ? null : list(mine);
    const out = list(selected).filter(c => c !== '*' && (!allow || allow.includes(c)));
    return out;
  };
  const mineOf = (auth, roster) => {
    const a = auth && list(auth.campaigns);
    if (a.length) return a;
    const r = roster && auth && roster.get && roster.get(auth.id);
    return list(r && r.campaigns);
  };
  DF.accessCampaigns = { canStar, options, payload, mineOf, list };
})();
