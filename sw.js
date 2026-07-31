'use strict';

// ====== SERVICE WORKER ======
// Makes Sweet, Sweet World load instantly and keep working with no network —
// the point being an iPad added to the Home Screen that still plays in the car.
//
// Saves are NOT touched here. They live in IndexedDB/localStorage and stay on
// the device that made them; this worker only caches the app itself.
//
// Bump CACHE_VERSION whenever the shell changes. Everything from an older
// version is deleted on activate, so a bad cache can never outlive a deploy.
const CACHE_VERSION = 'candy-world-v2';

// The exact URLs index.html requests, query strings included: the `?v=` suffix
// is the app's cache-busting scheme, so a bumped script is simply a new entry.
const APP_SHELL = [
    './',
    './index.html',
    './manifest.webmanifest',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/apple-touch-icon.png',
    './css/style.css?v=91',
    './js/core.js?v=94',
    './js/math.js?v=6',
    './js/noise.js?v=33',
    './js/blocks.js?v=20',
    './js/items.js?v=18',
    './js/state.js?v=98',
    './js/events.js?v=7',
    './js/audio.js?v=84',
    './js/effects.js?v=75',
    './js/tools.js?v=57',
    './js/crafting.js?v=23',
    './js/quests.js?v=84',
    './js/mobs.js?v=89',
    './js/webgl.js?v=35',
    './js/world.js?v=89',
    './js/drops.js?v=14',
    './js/oven.js?v=64',
    './js/utilities.js?v=83',
    './js/farming.js?v=87',
    './js/mechanisms.js?v=95',
    './js/structures.js?v=80',
    './js/chunk-streaming.js?v=89',
    './js/persistence-db.js?v=95',
    './js/persistence.js?v=96',
    './js/player.js?v=90',
    './js/input.js?v=88',
    './js/touch.js?v=2',
    './js/render.js?v=66',
    './js/ui.js?v=97',
    './js/acceptance-audit.js?v=113',
    './js/world-slots.js?v=100',
    './js/main.js?v=81',
    './js/chunk-worker.js'
];

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_VERSION);
        // Cached individually: one 404 from a renamed asset must not abandon
        // the whole precache and leave the player with no offline copy at all.
        await Promise.all(APP_SHELL.map(url =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
        ));
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter(name => name !== CACHE_VERSION).map(name => caches.delete(name)));
        await self.clients.claim();
    })());
});

self.addEventListener('message', event => {
    if(event.data === 'skip-waiting') self.skipWaiting();
});

async function networkFirst(request) {
    const cache = await caches.open(CACHE_VERSION);
    try {
        const response = await fetch(request);
        if(response && response.ok) cache.put(request, response.clone());
        return response;
    } catch(_) {
        return (await cache.match(request)) ||
            (await cache.match('./index.html')) ||
            (await cache.match('./')) ||
            Response.error();
    }
}

async function staleWhileRevalidate(request) {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(request);
    const network = fetch(request).then(response => {
        if(response && response.ok) cache.put(request, response.clone());
        return response;
    }).catch(() => null);
    // Serving the cached copy first is what makes an offline launch instant;
    // the refresh lands in the cache for the next load.
    return cached || (await network) || Response.error();
}

self.addEventListener('fetch', event => {
    const request = event.request;
    if(request.method !== 'GET') return;
    const url = new URL(request.url);
    if(url.origin !== self.location.origin) return;
    // Always try the network for the page itself so a deploy is picked up on
    // the next online launch instead of being pinned to a cached shell.
    if(request.mode === 'navigate') { event.respondWith(networkFirst(request)); return; }
    event.respondWith(staleWhileRevalidate(request));
});
