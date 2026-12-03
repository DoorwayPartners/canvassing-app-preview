// Canvassing App — DataStore: the one place that decides where the app's data lives.
//   mock      (default) the app talks to config API_URL exactly as before: the in-browser demo server (API_URL 'demo') or the Apps Script sync URL.
//   supabase  (opt-in: ?backend=supabase = the DEMO project, ?backend=live = the LIVE project; remembered on this device; ?backend=mock switches back) the SAME sync protocol is answered by Supabase:
//             email + password sign-in, one sync_v1 RPC per sync (idempotent events, delta + cursor pull, RLS), realtime pokes, 24 h re-login.
// Interface (both backends): DF.dataStore.request(body) → the sync JSON the app already understands ({ action: 'sync' | 'pin_login' | 'redeem_invite' | 'events', ... }).
// The rest of the app is unchanged: in Supabase mode API_URL becomes 'supabase://sync' and window.fetch answers it (like the demo does for 'demo').
// No service-role key lives here. The publishable key is public by design: it reaches only what RLS allows a signed-in user to see.
(function () {
  'use strict';
  const DF = window.DF; if (!DF) return;
  const cfg = DF.cfg, DAY_MS = 24 * 3600 * 1000, LIB = 'vendor/supabase-js-2.120.0.umd.js';
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }, del: k => { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } } };
  const asked = new URLSearchParams(location.search).get('backend');
  if (asked === 'supabase' || asked === 'live' || asked === 'mock') ls.set('df.backend', asked);
  const want = ls.get('df.backend'), SB = (want === 'live' ? cfg.SUPABASE_LIVE : cfg.SUPABASE) || {};          // ?backend=live → the LIVE project (turf-signal-live); ?backend=supabase → the DEMO project
  const backend = (want === 'supabase' || want === 'live') && SB.URL && SB.KEY ? 'supabase' : 'mock', target = backend === 'supabase' && want === 'live' ? 'live' : backend === 'supabase' ? 'supabase' : 'mock';
  const ds = DF.dataStore = { backend, target, FLAG: false, SESSION_MS: DAY_MS };

  // ---------- mock: the current behaviour (plain POST to the configured URL) ----------
  ds.request = async body => {
    const url = DF.sync.syncUrl(); if (!url) return { ok: false, error: 'offline' };
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
    return res.json();
  };
  if (backend !== 'supabase') return;

  // ---------- supabase ----------
  if (ls.get('df.backend_used') !== target) { ['df.user', 'df.session', 'df.campaign'].forEach(k => ls.del(k)); }   // a PIN user / session from the mock must never carry over
  ls.set('df.backend_used', target);                                                  // demo ↔ live ↔ mock never share a session, a user or local data
  ds.SESSION_MS = Number(ls.get('ca.sb.session_ms')) || DAY_MS;                      // the real length is a per-company setting (session_hours): learned from every sync (session_exp), 24 h until then
  cfg.DEMO = ''; cfg.API_URL = 'supabase://sync'; cfg.DB_NAME = cfg.DB_NAME + (target === 'live' ? '_live' : '_sb'); cfg.ROSTER = []; ds.FLAG = true;       // own IndexedDB: mock and Supabase data never mix
  const hash0 = location.hash || '', recoveryHash = /(^|[#&])type=recovery(&|$)/.test(hash0), linkError = (/[#&]error_description=([^&]*)/.exec(hash0) || [])[1];
  let inviteTok = (new URLSearchParams(location.search).get('token') || ''); if (!/^[A-Za-z0-9_-]{20,64}$/.test(inviteTok)) inviteTok = '';   // an invite link (?token=) is redeemed by the redeem-invite Edge Function
  let sb = null, loading = null, profile = null, timer = 0, channel = null, pokeAt = 0, pokeTimer = 0, recoveryEvt = false;

  const loadLib = () => loading || (loading = new Promise((ok, no) => {
    if (window.supabase && window.supabase.createClient) return ok();
    const s = document.createElement('script'); s.src = LIB; s.onload = () => ok(); s.onerror = () => no(new Error('supabase library did not load')); document.head.appendChild(s);
  }));
  async function client() {
    if (sb) return sb; await loadLib();
    sb = window.supabase.createClient(SB.URL, SB.KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit', storageKey: 'ca.sb.auth' } });
    sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') recoveryEvt = true; });
    return sb;
  }
  ds.client = client;
  const b64 = s => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));
  const claims = tok => { try { return b64(String(tok).split('.')[1]); } catch (e) { return {}; } };
  // the login moment = the JWT's password-sign-in stamp (never changes when the token refreshes) = the server session's created_at
  const loginMs = s => { const c = claims(s && s.access_token), t = (c.amr && c.amr[0] && c.amr[0].timestamp) || c.iat; return (t ? t * 1000 : Date.now()); };
  const expMs = s => loginMs(s) + ds.SESSION_MS;
  ds.expMs = expMs;
  async function session() { const c = await client(), r = await c.auth.getSession(); return r && r.data && r.data.session || null; }
  let ending = null;
  const endSession = () => ending || (ending = client().then(c => c.auth.signOut()).catch(() => {}).then(() => setTimeout(() => { ending = null; }, 3000)));   // one sign-out however many paths notice the expiry (a second one would 403)
  let lapsedAt = 0, ENDED = '';
  const hoursNow = () => Math.round(ds.SESSION_MS / 36e5), setEnded = () => { ENDED = 'Your ' + hoursNow() + '-hour sign-in ended. Sign in again.'; }; setEnded();
  // server session_exp = the session's start + the company's session_hours: keep the phone's timer in step with it
  function learnHours(j, s) { const ms = j && j.session_exp && s ? Number(j.session_exp) - loginMs(s) : 0; if (ms >= 36e5 * 0.9 && ms <= 36e5 * 169) { const h = Math.round(ms / 36e5) * 36e5; if (h !== ds.SESSION_MS) { ds.SESSION_MS = h; ls.set('ca.sb.session_ms', String(h)); setEnded(); } } }
  async function fresh() { const s = await session(); if (s && Date.now() >= expMs(s)) { lapsedAt = Date.now(); endSession(); } return s && Date.now() < expMs(s) ? s : null; }

  // ---------- the sync protocol, answered by Supabase ----------
  async function request(body) {
    body = body || {};
    if (body.action === 'pin_login' || body.action === 'redeem_invite' || body.action === 'events') return { ok: false, error: 'unsupported' };
    const c = await client(), s = await fresh(); if (!s) return { ok: false, error: 'auth' };
    const req = { events: Array.isArray(body.events) ? body.events.slice(0, 500) : [], since: body.since || '', cursor: body.cursor || '', limit: 'cursor' in body ? 1000 : 5000 };   // an old client with no cursor gets everything in one page
    let r = await c.rpc('sync_v1', { req });
    if (r.error && (r.status === 401 || /jwt|expired/i.test(r.error.message || ''))) { const rf = await c.auth.refreshSession(); if (rf.error) return { ok: false, error: 'auth' }; r = await c.rpc('sync_v1', { req }); }
    if (r.error) { if (!r.status) throw new TypeError('network'); return { ok: false, error: r.status === 401 || r.status === 403 ? 'auth' : 'server', detail: String(r.error.message || '').slice(0, 200) }; }
    learnHours(r.data, s);
    return r.data;
  }
  ds.request = request;
  // admin RPCs (seats, roster, settings, platform view): same fresh-session rule as sync; every answer is { ok, ... } and the SERVER decides what is allowed
  ds.rpc = async (fn, args) => { const c = await client(), s = await fresh(); if (!s) return { ok: false, error: 'auth', message: 'Sign in again.' };
    const r = await c.rpc(fn, args || {}); if (r.error) return { ok: false, error: 'server', message: String(r.error.message || 'Something went wrong').slice(0, 160) }; return r.data; };
  const real = window.fetch.bind(window);
  window.fetch = function (u, o) {
    const url = typeof u === 'string' ? u : u && u.url;
    if (!/^supabase:\/\//.test(String(url))) return real(u, o);
    return (async () => {
      let out; if (o && o.method === 'POST') { let b = {}; try { b = JSON.parse(String(o.body || '{}')); } catch (e) { /* ignore */ } out = await request(b); } else out = { ok: true, app: 'canvassing-app', backend: 'supabase' };
      return new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json' } });
    })();
  };

  // ---------- realtime: a poke = "something changed", the normal sync does the work (idempotent, RLS-checked) ----------
  async function startRealtime() {
    if (channel) return; const c = await client();
    const poke = () => { const wait = Math.max(1500, 4000 - (Date.now() - pokeAt)); clearTimeout(pokeTimer); pokeTimer = setTimeout(() => { pokeAt = Date.now(); if (DF.sync && DF.sync.flush) DF.sync.flush(); }, wait); };
    channel = c.channel('ca-live').on('postgres_changes', { event: '*', schema: 'public', table: 'leaderboard_totals' }, poke).on('postgres_changes', { event: '*', schema: 'public', table: 'leads' }, poke).subscribe();
  }
  function stopRealtime() { if (channel && sb) { sb.removeChannel(channel); } channel = null; clearTimeout(pokeTimer); }

  // ---------- 24-hour sign-in ----------
  // Server side: every policy checks the session is < 24 h old (migration 2). Client side: this timer + the same check at boot, so a phone shows the sign-in sheet at once.
  const $ = id => DF.$('#' + id);
  async function expire(msg) {
    clearInterval(timer); timer = 0; stopRealtime();
    await endSession();
    DF.clearSession(); DF.store.set('user', null); profile = null;
    return ui.reauth(msg || ENDED);
  }
  ds.expire = expire;
  function watch() {
    clearInterval(timer);
    const tick = async () => { const s = await session(); if (!s || Date.now() >= expMs(s)) { if (!$('modal-signin').classList.contains('open')) expire(); } };
    timer = setInterval(tick, 30000); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
  }

  async function loadProfile(s) {
    const c = await client();
    try {
      const r = await c.from('profiles').select('rep_id,name,role,team,color,campaigns,orgs(slug,name)').eq('id', s.user.id).maybeSingle();
      if (r.error && !r.status) throw new TypeError('network');
      if (r.error || !r.data) return null;
      const p = r.data, rep = { id: p.rep_id, name: p.name, role: p.role === 'owner' ? 'Owner' : p.role === 'manager' ? 'Manager' : 'Agent', team: p.team || '', color: p.color, campaigns: p.campaigns || ['*'] };
      DF.store.set('sb_profile', { uid: s.user.id, rep, org: p.orgs && p.orgs.slug || '' }); return rep;
    } catch (e) { const cached = DF.store.get('sb_profile', null); return cached && cached.uid === s.user.id ? cached.rep : null; }   // offline: the profile this phone already knows
  }
  async function adopt(s) {
    const rep = await loadProfile(s); if (!rep) return null;
    const prev = ls.get('ca.sb.uid');
    if (prev && prev !== s.user.id) {                                             // a different person on this phone: their doors and unsent taps must not be inherited
      ls.set('ca.sb.uid', s.user.id); await new Promise(r => { const q = indexedDB.deleteDatabase(cfg.DB_NAME); q.onsuccess = q.onerror = q.onblocked = () => r(); }); location.reload(); return new Promise(() => {});
    }
    ls.set('ca.sb.uid', s.user.id);
    const org = (DF.store.get('sb_profile', {}) || {}).org; if (org) cfg.ORG_ID = org;
    await DF.roster.save(DF.roster.all().filter(x => x.id !== rep.id).concat([Object.assign({}, DF.roster.get(rep.id) || {}, rep)]));
    DF.setSession({ session: 'supabase', session_exp: expMs(s) });
    if (!DF.setUser(rep.id)) return null;
    DF.setCampaign(DF.defaultCampaign(DF.roster.get(rep.id)));
    watch(); startRealtime().catch(() => {});
    return rep;
  }

  // ---------- sign-in sheet (the existing #modal-signin, rebuilt for email + password; existing CSS only) ----------
  const text = (id, t) => { const n = $(id); if (n) n.textContent = t; };
  function build() {
    const f = $('signin-form'); if (f.dataset.sb) return f; f.dataset.sb = '1';
    ['signin-name', 'signin-id-row', 'signin-pin-row'].forEach(id => { const n = $(id); if (n) (n.closest('label') || n).remove(); });
    f.querySelectorAll('button[type=submit]').forEach(n => n.remove());
    const foot = f.querySelector('.signin-foot'), err = $('signin-err');
    const rows = document.createElement('div');
    rows.innerHTML = '<label id="sb-email-row"><span>Email</span><input id="sb-email" name="username" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="120" inputmode="email"></label>'
      + '<label id="sb-pass-row"><span id="sb-pass-label">Password</span><input id="sb-pass" name="password" type="password" autocomplete="current-password" maxlength="72"></label>'
      + '<label id="sb-pass2-row" hidden><span>Confirm password</span><input id="sb-pass2" name="password2" type="password" autocomplete="new-password" maxlength="72"></label>';
    err.before(rows);
    err.insertAdjacentHTML('afterend', '<button class="btn primary wide" id="sb-submit" type="submit">Sign in</button><button class="btn wide" id="sb-forgot" type="button">Forgot password?</button><button class="btn wide" id="sb-back" type="button" hidden>Back to sign in</button><button class="btn wide" id="sb-demo" type="button">Use the offline demo instead</button>');
    foot.textContent = 'Signed-in sessions last ' + hoursNow() + ' hours.';
    $('sb-demo').onclick = () => { ls.set('df.backend', 'mock'); ['df.user', 'df.session', 'df.campaign'].forEach(k => ls.del(k)); location.href = location.pathname + '?backend=mock'; };
    return f;
  }
  function render(mode, msg) {
    const f = build(), reset = mode === 'reset', forgot = mode === 'forgot', inv = mode === 'invite';
    f.dataset.mode = mode;
    text('signin-title', inv ? 'Create your account' : reset ? 'Choose a new password' : forgot ? 'Reset your password' : 'Sign in');
    const sub = f.querySelector('[data-brand="loginSubtitle"]');
    if (sub) sub.textContent = reset ? 'Enter a new password for this account.' : forgot ? 'We will email a reset link if that address has an account.' : inv ? 'Choose an email and a password to join your team.' : 'Sign in to start your doors';
    $('sb-email-row').hidden = reset; $('sb-pass-row').hidden = forgot; $('sb-pass2-row').hidden = !(reset || inv);
    text('sb-pass-label', reset || inv ? (inv ? 'Choose a password (10+ characters)' : 'New password (10+ characters)') : 'Password'); $('sb-pass').autocomplete = reset || inv ? 'new-password' : 'current-password';
    text('sb-submit', inv ? 'Create account' : reset ? 'Save new password' : forgot ? 'Email me a reset link' : 'Sign in');
    $('sb-forgot').hidden = mode !== 'login'; $('sb-back').hidden = mode === 'login'; text('sb-back', inv ? 'I already have an account' : 'Back to sign in');
    $('signin-banner').hidden = !(msg && msg.banner); if (msg && msg.banner) text('signin-banner', msg.banner);
    text('signin-err', msg && msg.err || ''); $('signin-err').classList.toggle('ok', !!(msg && msg.ok));
    DF.openModal('modal-signin');
  }
  const wrongCreds = e => /invalid login|invalid credentials/i.test(e.message || '');
  const friendly = e => !e ? '' : e.status === 429 || /rate limit|too many/i.test(e.message || '') ? 'Too many tries right now: wait a few minutes.' : wrongCreds(e) ? 'Wrong email or password.' : !e.status ? 'No connection: try again.' : String(e.message || 'Something went wrong').slice(0, 120);

  const INVITE_ERR = { invalid: 'This invite link is invalid, already used or expired. Ask your owner for a new one.', email_taken: 'That email already has an account. Tap "I already have an account" to sign in.', weak_password: 'Use at least 10 characters.', bad_email: 'Enter a valid email address.', rep_id_taken: 'That rep ID is already taken. Ask your owner for a new invite.' };
  function flow(opts) {
    opts = opts || {};
    return new Promise(async resolve => {
      const c = await client(); let mode = opts.reset ? 'reset' : opts.invite ? 'invite' : 'login';
      const f = build(), show = (m, msg) => { mode = m; render(m, msg); };
      show(mode, { banner: opts.banner, err: opts.err, ok: !!opts.ok });
      $('sb-forgot').onclick = () => show('forgot', {});
      $('sb-back').onclick = () => { inviteTok = ''; show('login', {}); };
      f.onsubmit = async e => {
        e.preventDefault(); const email = $('sb-email').value.trim().toLowerCase(), pass = $('sb-pass').value, btn = $('sb-submit'); btn.disabled = true;
        try {
          if (mode === 'forgot') {
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return render('forgot', { err: 'Enter your email address.' });
            const r = await c.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + '?backend=' + target });
            return render('forgot', r.error && (r.error.status === 429 || /rate/i.test(r.error.message || '')) ? { err: 'Reset emails are limited right now. Try again in an hour or ask your owner.' } : { err: 'If that email has an account, a reset link is on its way. Check your inbox.', ok: true });
          }
          if (mode === 'reset') {
            if (pass.length < 10) return render('reset', { err: 'Use at least 10 characters.' }); if (pass !== $('sb-pass2').value) return render('reset', { err: 'The two passwords do not match.' });
            const r = await c.auth.updateUser({ password: pass }); if (r.error) return render('reset', { err: friendly(r.error) });
            await c.auth.signOut(); DF.closeModal('modal-signin'); history.replaceState(null, '', location.pathname + '?backend=' + target);
            return resolve({ again: true, msg: { err: 'Password updated. Sign in with your new password.', ok: true } });
          }
          if (mode === 'invite') {
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return render('invite', { err: 'Enter your email address.' });
            if (pass.length < 10) return render('invite', { err: 'Use at least 10 characters.' }); if (pass !== $('sb-pass2').value) return render('invite', { err: 'The two passwords do not match.' });
            const rr = await fetch(SB.URL + '/functions/v1/redeem-invite', { method: 'POST', headers: { apikey: SB.KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: inviteTok, email, password: pass }) }), j = await rr.json().catch(() => ({}));
            if (!j.ok) return render('invite', { err: INVITE_ERR[j.error] || 'Could not create the account: try again.' });
            inviteTok = ''; history.replaceState(null, '', location.pathname + '?backend=' + target);
            const r2 = await c.auth.signInWithPassword({ email, password: pass }); if (r2.error) return resolve({ again: true, msg: { err: 'Account created. Sign in with your email and password.', ok: true } });
            const rep2 = await adopt(r2.data.session); if (!rep2) return render('invite', { err: 'Account created, but it has no access yet. Ask your owner.' });
            DF.closeModal('modal-signin'); return resolve({ rep: rep2 });
          }
          if (!email || !pass) return render('login', { err: 'Enter your email and password.' });
          const r = await c.auth.signInWithPassword({ email, password: pass });
          if (r.error) return render('login', { err: friendly(r.error) });
          const rep = await adopt(r.data.session);
          if (!rep) { await c.auth.signOut(); return render('login', { err: 'This account has no access yet. Ask your owner.' }); }
          DF.closeModal('modal-signin'); $('sb-pass').value = ''; resolve({ rep });
        } catch (x) { render(mode, { err: friendly({ message: String(x && x.message || x) }) }); }
        finally { btn.disabled = false; }
      };
    });
  }

  async function signIn(inv, opts) {
    opts = opts || {}; const c = await client();
    let pending = opts.msg ? { err: opts.msg.err, ok: opts.msg.ok } : null;
    if (recoveryHash || recoveryEvt) {                                              // came in from the "reset password" email
      await new Promise(r => setTimeout(r, 400));
      if (recoveryEvt || (await session())) { const r = await flow({ reset: true }); if (r.again) pending = r.msg; }
      else pending = { err: 'That reset link has expired. Request a new one with "Forgot password?".' };
    } else if (linkError) pending = { err: 'That reset link has expired. Request a new one with "Forgot password?".' };
    if (inviteTok && !recoveryHash) pending = Object.assign({ invite: true }, pending || {});
    for (;;) {
      if (!opts.force && !(pending && pending.invite)) { const s = await fresh(); if (s) { const rep = await adopt(s); if (rep) return; } else if (await session()) { await c.auth.signOut().catch(() => {}); pending = pending || { err: ENDED }; } else if (Date.now() - lapsedAt < 60000) pending = pending || { err: ENDED }; }
      opts.force = false;
      const r = await flow(Object.assign({ banner: opts.banner }, pending || {})); pending = null;
      if (r.rep) return;
      pending = r.msg;
    }
  }
  const ui = {
    signIn,
    reauth: msg => { const text0 = typeof msg === 'string' ? msg : Date.now() - lapsedAt < 60000 ? ENDED : 'Sign in to sync your doors'; if ($('modal-signin').classList.contains('open')) { if (!$('signin-banner').hidden && text0 === ENDED) text('signin-banner', ENDED); return Promise.resolve(); } DF.clearSession(); return signIn(null, { force: true, banner: text0 }).then(() => DF.sync && DF.sync.flush()); },
    signOut: async () => { try { const c = await client(); await c.auth.signOut(); } catch (e) { /* offline */ } DF.store.set('user', null); DF.clearSession(); setTimeout(() => location.reload(), 50); }
  };
  ds.authUi = ui;
})();
