/* Darli: versioned, offline-first application shell. Never manages app data. */
'use strict';
const VERSION = '1.2.3';
const SCOPE = new URL(self.registration.scope);
const PREFIX = 'darli-shell:' + SCOPE.pathname + ':';
const CACHE = PREFIX + VERSION;
const SHELL = [
  ['index.html','text/html'],
  ['styles.css','text/css'],
  ['app.js','javascript'],
  ['model.js','javascript'],
  ['install.js','javascript'],
  ['manifest.webmanifest','json'],
  ['icon-192.png','image/png'],
  ['icon-512.png','image/png'],
  ['icon-android-192.png','image/png'],
  ['icon-android-512.png','image/png'],
  ['wordmark.png','image/png'],
  ['release.json','json']
];
const pathFor = file => new URL(file, SCOPE).href;
const cacheableUrls = new Set(SHELL.map(([name]) => pathFor(name)));
function matchesContent(response, type) {
  const value = response.headers.get('content-type');
  // Some static hosts assign a generic type to manifest files and scripts.
  const ct = (value || '').toLowerCase();
  if (ct.includes(type) || ct.includes('application/octet-stream') || !ct) return true;
  return type === 'javascript' && ct.includes('ecmascript');
}
async function stageShell() {
  const resources = await Promise.all(SHELL.map(async ([file,type]) => {
    const url = pathFor(file);
    const response = await fetch(url, {cache:'reload', credentials:'same-origin'});
    if (!response.ok || response.redirected || !matchesContent(response,type)) {
      throw new Error('Darli shell asset unavailable: ' + file);
    }
    return [url,response];
  }));
  const assets = Object.fromEntries(resources);
  const release = await assets[pathFor('release.json')].clone().json();
  if (release.version !== VERSION) throw new Error('Darli release/version mismatch');
  const document = await assets[pathFor('index.html')].clone().text();
  const expected = 'content="' + VERSION + '"';
  if (!document.split(/<meta /i).some(part => /^name="darli-version"\s/i.test(part) &&
      part.split('>',1)[0].includes(expected))) throw new Error('Darli HTML/version mismatch');
  // Read all bodies before publishing any entries, so interrupted downloads cannot stage a partial shell.
  // If the cache exists, leave it intact on a failed reinstall of the same version.
  const complete = await Promise.all(resources.map(async ([url,response],i) => {
    const file=SHELL[i][0];
    const bytes=await response.clone().arrayBuffer();
    if(file!=='release.json'&&file!=='index.html'){
      const expectedHash=release.sha256?.[file];
      if(typeof expectedHash!=='string'||!/^[a-f0-9]{64}$/.test(expectedHash))throw new Error('Darli shell fingerprint missing: '+file);
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
      const text=Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('');
      if(text!==expectedHash)throw new Error('Darli shell fingerprint mismatch: '+file);
    }
    return [url,response];
  }));
  const existed = await caches.has(CACHE);
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(complete.map(([url,response])=>cache.put(url,response)));
  } catch (error) {
    if (!existed) await caches.delete(CACHE);
    throw error;
  }
}

self.addEventListener('install', event => event.waitUntil(stageShell()));
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Only clear previous Darli shells in this scope, after this version is installed.
    const names = await caches.keys();
    await Promise.allSettled(names.filter(x=>x.startsWith(PREFIX) && x!==CACHE).map(x=>caches.delete(x)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type === 'DARLI_VERSION') event.ports[0]?.postMessage({version:VERSION});
  if (event.data?.type === 'DARLI_ACTIVATE' && event.data.version === VERSION) {
    event.waitUntil(self.skipWaiting());
  }
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== SCOPE.origin) return;
  const bare = url.origin + url.pathname;
  // Release metadata remains a direct network freshness check.
  if (bare === pathFor('release.json')) return;
  const isHome = event.request.mode === 'navigate' && (url.pathname === SCOPE.pathname || bare === pathFor('index.html'));
  if (!isHome && !cacheableUrls.has(bare)) return;
  const cacheKey = isHome ? pathFor('index.html') : bare;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return await cache.match(cacheKey) || fetch(event.request);
  })());
});
