// Canvassing App — Geocoders: provider hook for address -> point. Order: 1) local demo door index (instant, offline), 2) cache, 3) Nominatim (OSM, <= 1 request/s),
// 4) US Census (street-INTERPOLATED, marked as such; the Census API sends no CORS header, so a browser cannot call it unless CENSUS_URL points at a proxy), 5) Esri stub
// (disabled without a key; results may not be stored on the anonymous tier, so it is never cached). Pure + injectable (fetch, clock, storage) so Node tests need no network.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./GeoCore.js')); else root.CA_GEOCODERS = factory(root.CA_GEO); })(this, function (G) {
  'use strict';
  const DAY = 864e5, TTL_HIT = 90 * DAY, TTL_MISS = 7 * DAY, CAP = 3000;
  const sleepReal = ms => new Promise(r => setTimeout(r, ms));

  // one request at a time, at least minMs between starts
  function gate(minMs, now, sleep) {
    let next = 0, chain = Promise.resolve();
    return fn => { const p = chain.then(async () => { const w = next - now(); if (w > 0) await sleep(w); next = now() + minMs; return fn(); }); chain = p.catch(() => {}); return p; };
  }
  // persistent address cache: { key: { r: ref | null, t: ms } }. storage = { getItem, setItem } (localStorage) or null (memory only).
  function cache(storage, name, now) {
    let m = {}, dirty = 0; try { m = JSON.parse(storage && storage.getItem(name) || '{}') || {}; } catch (e) { m = {}; }
    const save = () => { dirty = 0; if (!storage) return; try { storage.setItem(name, JSON.stringify(m)); } catch (e) { /* quota: memory copy still works */ } };
    return {
      get(k) { const e = m[k]; if (!e) return undefined; if (now() - e.t > (e.r ? TTL_HIT : TTL_MISS)) { delete m[k]; return undefined; } return e.r; },
      set(k, r) {
        m[k] = { r: r || null, t: now() };
        const ks = Object.keys(m); if (ks.length > CAP) ks.sort((a, b) => m[a].t - m[b].t).slice(0, ks.length - CAP).forEach(x => delete m[x]);
        if (++dirty >= 20) save();
      }, flush: save, size: () => Object.keys(m).length
    };
  }
  async function getJson(fetchFn, url, ms) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null, t = ctl && setTimeout(() => ctl.abort(), ms || 12000);
    try { const res = await fetchFn(url, Object.assign({ headers: { Accept: 'application/json' } }, ctl ? { signal: ctl.signal } : {})); if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; throw e; } return await res.json(); }
    finally { if (t) clearTimeout(t); }
  }
  const qs = o => Object.keys(o).filter(k => o[k] !== '' && o[k] != null).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(o[k])).join('&');
  const wantNum = a => G.houseNumber(a.address);
  const numOf = v => String(v || '').toUpperCase().split(/[;,\-\s]+/).filter(Boolean);

  // ---- 1. local index: rows [lat, lng, number, street, zip, ring] (the demo door index; public address points, no residents) ----
  function demoIndex(data) {
    const rows = data && data.rows || [], by = {};
    rows.forEach(r => { by[G.houseNumber(r[2]) + ' ' + G.normStreet(r[3]) + '|' + r[4]] = r; });
    const find = a => by[wantNum(a) + ' ' + G.normStreet(String(a.address || '').replace(/^\s*\d+[A-Za-z]?\s+/, '')) + '|' + G.zip5(a.zip)];
    return { id: 'demo_index', local: true, enabled: () => rows.length > 0,
      lookup(a) { const r = find(a); return r ? { lat: r[0], lng: r[1], type: 'rooftop', score: 100, source: 'demo_index', ring: r[5] } : null; },
      async geocode(a) { return this.lookup(a); },
      async buildingAt(p) { return rows.some(r => G.inRing([p.lng, p.lat], r[5])) ? true : null; } };   // not in an indexed footprint = unknown (the index covers a few doors)
  }
  // ---- 2. Nominatim ----
  function nominatim(o) {
    const base = o.base || 'https://nominatim.openstreetmap.org', st = { id: 'nominatim', remote: true, blocked: '' };
    st.enabled = () => !st.blocked;
    const hit = e => { if (e && (e.status === 429 || e.status === 403)) st.blocked = 'rate_limited'; throw e; };
    st.geocode = a => o.gate(async () => {
      let arr; try { arr = await getJson(o.fetch, base + '/search?' + qs({ format: 'jsonv2', limit: 1, countrycodes: 'us', polygon_geojson: 1, addressdetails: 1,
        street: String(a.address || '').trim(), city: a.city, state: a.state, postalcode: G.zip5(a.zip) })); } catch (e) { return hit(e); }
      const r = Array.isArray(arr) && arr[0]; if (!r) return null;
      const lat = Number(r.lat), lng = Number(r.lon), g = r.geojson || {}, same = numOf(r.address && r.address.house_number).includes(wantNum(a));
      if (!isFinite(lat) || !isFinite(lng)) return null;
      if (!same) return { lat, lng, type: 'street', score: 50, source: 'nominatim' };               // street / town match only: never a door
      if (g.type === 'LineString' || g.type === 'MultiLineString') return { lat, lng, type: 'street_interpolated', score: 85, source: 'nominatim' };
      const ring = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0][0] : null;
      return Object.assign({ lat, lng, type: 'rooftop', score: ring ? 98 : 95, source: 'nominatim' }, ring ? { ring } : {});
    });
    st.buildingAt = p => o.gate(async () => {      // is this point inside an OSM building footprint?
      let r; try { r = await getJson(o.fetch, base + '/reverse?' + qs({ format: 'jsonv2', zoom: 18, polygon_geojson: 1, lat: p.lat, lon: p.lng })); } catch (e) { return hit(e); }
      const g = r && r.geojson; if (!r || r.error || !g) return false;
      if (g.type === 'Polygon') return G.inRing([p.lng, p.lat], g.coordinates[0]);
      if (g.type === 'MultiPolygon') return g.coordinates.some(c => G.inRing([p.lng, p.lat], c[0]));
      return false;
    });
    return st;
  }
  // ---- 3. US Census: free, street-interpolated (median ~20 m off, sometimes hundreds). CORS: no Access-Control-Allow-Origin, so browsers are blocked. ----
  function census(o) {
    const base = o.base || 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress', st = { id: 'census', remote: true, blocked: '' };
    st.enabled = () => !st.blocked;
    st.geocode = a => o.gate(async () => {
      let j; try { j = await getJson(o.fetch, base + '?' + qs({ address: [a.address, a.city, a.state, G.zip5(a.zip)].filter(Boolean).join(', '), benchmark: 'Public_AR_Current', format: 'json' })); }
      catch (e) { if (e instanceof TypeError) st.blocked = 'cors'; else if (e && e.status === 429) st.blocked = 'rate_limited'; throw e; }   // TypeError from fetch() = blocked by CORS / offline: say so, and let the chain know it was an error (not a miss)
      const m = j && j.result && j.result.addressMatches && j.result.addressMatches[0]; if (!m || !m.coordinates) return null;
      return { lat: m.coordinates.y, lng: m.coordinates.x, type: 'street_interpolated', score: 85, source: 'census' };
    });
    return st;
  }
  // ---- 4. Esri World Geocoder: STUB, disabled until a key is configured (CA ESRI_KEY). Needs an ArcGIS key with storage permission for production; nothing is signed up. ----
  function esri(o) {
    const key = o.key || '', st = { id: 'esri', remote: true };
    st.enabled = () => !!key;
    st.geocode = async a => {
      if (!key) return null;
      const j = await getJson(o.fetch, 'https://geocode-api.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?' + qs({ f: 'json', maxLocations: 1, outFields: 'Addr_type', token: key,
        singleLine: [a.address, a.city, a.state, G.zip5(a.zip)].filter(Boolean).join(', ') })), c = j && j.candidates && j.candidates[0];
      return c && c.location ? { lat: c.location.y, lng: c.location.x, type: /PointAddress|Subaddress/.test(c.attributes && c.attributes.Addr_type) ? 'rooftop' : 'street_interpolated', score: c.score || 0, source: 'esri', nocache: true } : null;
    };
    return st;
  }

  const RANK = { rooftop: 3, street_interpolated: 2, street: 1 };
  // chain: local providers -> cache -> remote providers in order. providers = [..] in priority order.
  function create(o) {
    o = o || {}; const now = o.now || Date.now, sleep = o.sleep || sleepReal, fetchFn = o.fetch || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    const memo = cache(o.storage || null, o.cacheName || 'ca_geo_cache_v1', now), nGate = gate(o.nominatimMs || 1000, now, sleep), cGate = gate(o.censusMs || 250, now, sleep);
    const providers = o.providers || [demoIndex(o.demo), nominatim({ fetch: fetchFn, gate: nGate, base: o.nominatimUrl }), census({ fetch: fetchFn, gate: cGate, base: o.censusUrl }), esri({ fetch: fetchFn, key: o.esriKey })];
    const live = () => providers.filter(p => p.enabled());
    // sync: cache + local providers only (no network). undefined = not known locally.
    function peek(a) {
      for (const p of live()) if (p.local) { const r = p.lookup(a); if (r) return r; }
      return memo.get(G.addrKey(a));
    }
    async function locate(a) {
      const hit = peek(a); if (hit !== undefined) return hit;
      let best = null, errored = false;
      for (const p of live().filter(x => !x.local)) {
        let r = null; try { r = await p.geocode(a); } catch (e) { r = null; errored = true; }
        if (r && (!best || (RANK[r.type] || 0) > (RANK[best.type] || 0))) best = r;
        if (best && best.type === 'rooftop') break;
      }
      if (!(best && best.nocache) && (best || !errored)) memo.set(G.addrKey(a), best);   // a failed request is not a "not found": never cache it   // Esri anonymous-tier results may not be stored
      return best;
    }
    async function buildingAt(p) { for (const x of live()) if (x.buildingAt) { let v = null; try { v = await x.buildingAt(p); } catch (e) { v = null; } if (v !== null && v !== undefined) return v; } return null; }
    const remoteReady = () => live().some(p => p.remote && p.id !== 'esri');
    return { providers, peek, locate, buildingAt, remoteReady, cache: memo, blocked: () => providers.filter(p => p.blocked).map(p => p.id + ':' + p.blocked) };
  }
  return { create, gate, cache, demoIndex, nominatim, census, esri };
});
