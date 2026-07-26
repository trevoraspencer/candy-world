'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('the web app manifest is valid and installable', () => {
    const manifest = JSON.parse(read('manifest.webmanifest'));
    assert.equal(typeof manifest.name, 'string');
    assert.ok(manifest.short_name.length <= 12, 'short_name must fit under a Home Screen icon');
    assert.equal(manifest.display, 'standalone', 'standalone is what removes the Safari chrome');
    assert.ok(manifest.start_url);
    assert.ok(manifest.scope);
    assert.match(manifest.background_color, /^#[0-9a-f]{6}$/i);
    assert.match(manifest.theme_color, /^#[0-9a-f]{6}$/i);

    const sizes = manifest.icons.map(icon => icon.sizes);
    assert.ok(sizes.includes('192x192'), 'a 192px icon is required for installability');
    assert.ok(sizes.includes('512x512'), 'a 512px icon is required for installability');
    assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'), 'a maskable icon avoids letterboxing');
    for(const icon of manifest.icons) {
        const file = path.join(root, icon.src);
        assert.ok(fs.existsSync(file), `${icon.src} must exist`);
        // PNG signature — a mislabelled icon silently breaks installation.
        assert.deepEqual([...fs.readFileSync(file).subarray(0, 4)], [0x89, 0x50, 0x4E, 0x47], `${icon.src} must be a real PNG`);
    }
});

test('iOS Home Screen and viewport meta tags are present', () => {
    const html = read('index.html');
    assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes">/);
    assert.match(html, /<link rel="apple-touch-icon" href="icons\/apple-touch-icon\.png">/);
    assert.ok(fs.existsSync(path.join(root, 'icons/apple-touch-icon.png')));
    assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);

    const viewport = html.match(/<meta name="viewport" content="([^"]+)">/);
    assert.ok(viewport, 'a viewport meta tag is required');
    // viewport-fit=cover fills the display past the safe area; the scale locks
    // are what stop Safari pinch- and double-tap-zooming the game surface.
    assert.match(viewport[1], /viewport-fit=cover/);
    assert.match(viewport[1], /user-scalable=no/);
    assert.match(viewport[1], /maximum-scale=1/);
});

test('the service worker precaches every script index.html loads', () => {
    const html = read('index.html');
    const worker = read('sw.js');
    const shell = worker.slice(worker.indexOf('APP_SHELL'), worker.indexOf('self.addEventListener'));

    const referenced = [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map(match => match[1]);
    assert.ok(referenced.length > 20, 'sanity: index.html should reference the whole game');
    for(const asset of referenced) {
        assert.ok(shell.includes(`'./${asset}'`),
            `${asset} is loaded by index.html but missing from the service worker precache — it would not work offline`);
    }
    // The chunk worker is spawned at runtime, so it never appears as a tag.
    assert.ok(shell.includes('chunk-worker.js'), 'the chunk worker must be cached or terrain stalls offline');
    assert.ok(shell.includes("'./index.html'") && shell.includes("'./'"), 'both entry URLs must be cached');
});

test('the service worker only ever serves same-origin GETs and cleans old caches', () => {
    const worker = read('sw.js');
    assert.match(worker, /request\.method !== 'GET'/, 'non-GET requests must pass through untouched');
    assert.match(worker, /url\.origin !== self\.location\.origin/, 'cross-origin requests must pass through untouched');
    assert.match(worker, /caches\.delete/, 'stale cache versions must be purged on activate');
    assert.match(worker, /request\.mode === 'navigate'/, 'the page itself must be network-first so deploys land');
});

test('the deploy ships the installable assets rather than ignoring them', () => {
    const ignored = read('.assetsignore').split('\n').map(line => line.trim()).filter(Boolean);
    for(const shipped of ['sw.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png']) {
        assert.ok(!ignored.includes(shipped), `${shipped} must not be excluded from the deploy`);
        // A bare `*.md`-style pattern must not swallow these either.
        for(const pattern of ignored) {
            if(!pattern.includes('*')) continue;
            const expression = new RegExp('^' + pattern.split('*').map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + '$');
            assert.ok(!expression.test(shipped), `${shipped} is excluded by the "${pattern}" rule`);
        }
    }
});
