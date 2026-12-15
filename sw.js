/* Princess Kitty Defender: offline support.
   Everything is kept on the device. The game page opens straight from the saved copy (no waiting on the
   network); a fresh copy is fetched in the background, and if it's a newer version the game is told so it
   can offer "new version ready". Three.js, fonts and icons come straight from the cache. */
const CACHE = 'pkd-v13';   // (bake-4.json: a new bake)   // (bake-3.json: a new bake)   // (L3A: bake-2.json, a new bake)   // (DATA3: v10 adds the baked light, bake-1.json)   // (DATA2: v9 adds the street car models, cars-1.json)   // (DATA1: v8 adds PKR's voice clips, voice-1.json)   // (TEX2: v7 adds the garage and bike textures)   // (SCAN1: v6 adds the scanned textures)
const CORE = [
  './', './index.html', './apple-touch-icon.png', './icon-512.png', './manifest.json',
  './scan-roof.webp', './scan-wood.webp', './scan-wood-n.webp',   // (SCAN1: the scanned roof and upstairs floor, kept beside the page)
  './tex2-floor.webp', './tex2-wall.webp', './tex2-rubber.webp', './tex2-leather.webp',   // (TEX2: the garage and bike detail maps, kept beside the page)
  './voice-1.json', './cars-1.json', './bake-4.json',   // (DATA3: the baked light)   // (DATA2: the street cars)   // (DATA1: PKR's recorded voice; a new set of clips gets a new name, voice-2.json)
  'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js',
  'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.core.js',
  'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/objects/Reflector.js',
];
const buildOf = txt => { const m = txt.match(/const BUILD = '([^']+)'/); return m ? m[1] : ''; };
async function savedBuild(c, hit) {                                    // (QW1) the saved page's build, from its tiny note; the page itself is read only if the note is missing
  const b = await c.match('./__build'); if (b) { const t = await b.text(); if (t) return t; }
  if (!hit) return ''; const nb = buildOf(await hit.clone().text()); if (nb) await c.put('./__build', new Response(nb)); return nb;
}
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u =>
    fetch(u, u.startsWith('http') ? { mode: 'cors' } : { cache: 'no-cache' }).then(r => { if (r && r.ok) return c.put(u, r); }).catch(() => {})))));   // (only a good copy is kept: a failed download never gets stuck in the cache)
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
let refreshing = null;                                                // one background page refresh at a time
function refreshPage(c, oldBuild) {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const r = await fetch('./index.html', { cache: 'no-cache', credentials: 'same-origin' });   // (no-cache: skip the browser's 10-minute copy right after an update)
      if (!r || !r.ok) return;
      const txt = await r.clone().text(), nb = buildOf(txt);
      if (!nb) return;                                                // not the game page (a captive wifi page etc.): keep the good copy
      if (oldBuild && nb === oldBuild) return;                          // (QW1) the same version: no 8.7 MB re-save on every launch
      await c.put('./index.html', r); await c.put('./__build', new Response(nb));
      if (oldBuild && nb !== oldBuild) for (const cl of await self.clients.matchAll({ type: 'window' })) cl.postMessage({ type: 'pkd-update', build: nb });
    } catch (err) {} finally { refreshing = null; }
  })();
  return refreshing;
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (req.cache === 'no-store' || new URL(req.url).searchParams.has('check')) return;   // 'Check for updates' always asks the network
  const isPage = req.mode === 'navigate' || (req.destination === 'document');
  e.respondWith(caches.open(CACHE).then(async c => {
    if (isPage) {                                                     // the saved copy first: opens instantly, even on a slow connection
      const hit = (await c.match('./index.html')) || (await c.match('./'));
      if (hit) {
        const oldBuild = await savedBuild(c, hit);
        e.waitUntil(refreshPage(c, oldBuild));                        // ...and quietly fetch the latest for next time
        return hit;
      }
      try { const r = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }); if (r && r.ok) { c.put('./index.html', r.clone()); c.delete('./__build'); } return r; }
      catch (err) { return Response.error(); }
    }
    const hit = await c.match(req, { ignoreSearch: true });            // cache first for scripts, fonts and pictures
    if (hit) return hit;
    try { const r = await fetch(req); if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }
    catch (err) { return Response.error(); }
  }));
});
self.addEventListener('message', e => {                               // the game asks "is there a newer copy saved?" once it's ready to listen
  if (!e.data || e.data.type !== 'pkd-ask') return;
  e.waitUntil(caches.open(CACHE).then(async c => {
    if (refreshing) await refreshing;
    const hit = await c.match('./index.html'), b = hit ? await savedBuild(c, hit) : '';
    if (!e.source) return;
    if (b && b !== e.data.build) e.source.postMessage({ type: 'pkd-update', build: b });
    else e.source.postMessage({ type: 'pkd-same' });                 // (BOOT2_V1: "same" too, so the loading screen needn't wait for nothing)
  }));
});
