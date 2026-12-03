// Canvassing App 3.0 — Team › Connect (Owner only): the read-only live data API + optional webhook.
// Create key → 32 random bytes shown ONCE; only its SHA-256 goes to the server (api_key event, Owner-checked) and a label + fingerprint stay here.
// Revoke → api_key_revoke. Webhook → url + signing secret (webhook event); the server queues one JSON post per disposition and a 1-minute trigger
// sends them (X-Canvass-Signature = HMAC-SHA256 of the body). Endpoints: GET <api>?r=health|doors|events|stats_by_pack|stats_by_rep&key=…
(function () {
  'use strict';
  const DF = window.DF;
  const $ = s => DF.$(s);
  let lastKey = '';
  const keys = () => DF.sync.meta('api_keys') || [];
  const base = () => { if (DF.cfg.API_BASE) return String(DF.cfg.API_BASE).replace(/\/+$/, ''); const u = DF.sync.syncUrl(); return !u || u === 'demo' ? (location.origin + location.pathname.replace(/[^/]*$/, '') + 'api') : u; };
  function sample() {
    const k = lastKey || '<your key>';
    return ['GET ' + base() + '?r=health', 'GET ' + base() + '?r=doors&since=2026-12-01T00:00:00Z&limit=500&key=' + k, 'GET ' + base() + '?r=events&cursor=0&key=' + k,
      'GET ' + base() + '?r=stats_by_pack&from=2026-12-01&key=' + k, 'GET ' + base() + '?r=stats_by_rep&from=2026-12-01&key=' + k].join('\n');
  }
  function render() {
    $('#cx-keys').innerHTML = keys().map(k => '<tr data-h="' + DF.esc(k.h) + '"><td>' + DF.esc(k.label) + (k.revoked ? ' <small>(revoked)</small>' : '') + '</td><td>' + DF.fmtTime(k.at) + '</td><td><code>' + DF.esc(k.h.slice(0, 10)) + '</code></td><td>' +
      (k.revoked ? '' : '<button type="button" class="btn danger cx-rev">Revoke</button>') + '</td></tr>').join('') || '<tr><td colspan="4" class="empty">No keys yet</td></tr>';
    DF.$$('#cx-keys .cx-rev').forEach(b => b.addEventListener('click', () => revoke(b.closest('tr').dataset.h)));
    const hook = DF.sync.meta('webhook') || {}; if (document.activeElement !== $('#cx-hook')) $('#cx-hook').value = hook.url || '';
    $('#cx-sample').textContent = sample();
  }
  async function create() {
    if (!DF.isOwner()) return null;
    const label = ($('#cx-label').value.trim() || 'API key').slice(0, 40);
    const raw = 'ck_' + Array.from(crypto.getRandomValues(new Uint8Array(24))).map(b => ('0' + b.toString(16)).slice(-2)).join(''), h = await DF.sha256(raw);
    await DF.sync.setMeta('api_keys', [{ label, h, at: new Date().toISOString() }].concat(keys()));
    DF.sync.append({ type: 'api_key', h, label }); await DF.sync.flush();
    lastKey = raw; $('#cx-key').value = raw; $('#cx-once').hidden = false; $('#cx-label').value = '';
    render(); DF.toast('Key created: copy it now');
    return raw;
  }
  async function revoke(h) {
    if (!DF.isOwner()) return;
    await DF.sync.setMeta('api_keys', keys().map(k => k.h === h ? Object.assign({}, k, { revoked: true }) : k));
    DF.sync.append({ type: 'api_key_revoke', h }); DF.sync.flush(); render(); DF.toast('Key revoked');
  }
  async function saveHook() {
    if (!DF.isOwner()) return false;
    const url = $('#cx-hook').value.trim(), secret = $('#cx-secret').value.trim();
    if (url && !/^https:\/\/\S+$/.test(url)) { DF.toast('Webhook address must start with https://'); return false; }
    if (url && secret.length < 16) { DF.toast('Signing secret: at least 16 characters'); return false; }
    await DF.sync.setMeta('webhook', { url, on: !!url });
    DF.sync.append({ type: 'webhook', url, secret, on: !!url }); DF.sync.flush(); $('#cx-secret').value = '';
    DF.toast(url ? 'Webhook saved' : 'Webhook off'); return true;
  }
  async function test() {
    const out = $('#cx-out'); out.hidden = false;
    if (!lastKey) { out.textContent = 'Create a key first (keys are shown once, so a key made earlier has to be pasted into your other system).'; return null; }
    const u = DF.sync.syncUrl(); if (!u) { out.textContent = 'No server connected.'; return null; }
    try { const j = await (await fetch(u + '?r=events&limit=5&key=' + encodeURIComponent(lastKey))).json(); out.textContent = JSON.stringify(j, null, 2).slice(0, 4000); return j; }
    catch (e) { out.textContent = 'Could not reach the API: ' + (e.message || e); return null; }
  }
  function init() {
    $('#cx-new').addEventListener('click', create);
    $('#cx-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#cx-key').value); DF.toast('Key copied'); } catch (e) { $('#cx-key').select(); } });
    $('#cx-hook-save').addEventListener('click', saveHook);
    $('#cx-test').addEventListener('click', test);
    DF.bus.on('team:pane', p => { if (p === 'connect') render(); });
  }
  DF.connect = { init, render, create, revoke, saveHook, test, sample };
})();
