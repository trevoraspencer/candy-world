'use strict';
// Shared harness plumbing for the chunk-throughput autoresearch loop.
// HARNESS FILE — the optimizing agent must never edit anything in harness/.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

// Fresh sandboxed worker, identical technique to test/chunk-worker.test.js.
function loadWorker() {
    const messages = [];
    const context = { console, Uint8Array, Float32Array, ArrayBuffer, Math, JSON, Map, Set };
    context.globalThis = context;
    context.self = context;
    vm.createContext(context);
    context.importScripts = (...names) => {
        for (const name of names)
            vm.runInContext(fs.readFileSync(path.join(REPO_ROOT, 'js', name), 'utf8'), context, { filename: name });
    };
    context.postMessage = (message, transfers) => messages.push({ message, transfers });
    vm.runInContext(fs.readFileSync(path.join(REPO_ROOT, 'js/chunk-worker.js'), 'utf8'), context, { filename: 'chunk-worker.js' });
    return { context, messages };
}

// Fixed evaluation plan: 24 chunks, two seeds interleaved so per-seed caching
// bugs (stale seed offsets carried across messages) are caught by the hashes.
// Coordinates span interior terrain, coastal band, and underground cells.
function buildPlan() {
    const seedA = 'ratchet-seed-a', seedB = 'ratchet-seed-b';
    const a = [];
    for (let cx = 60; cx < 64; cx++) for (let cz = 60; cz < 64; cz++) a.push({ seed: seedA, cx, cz });
    const b = [
        { seed: seedB, cx: 1, cz: 64 }, { seed: seedB, cx: 126, cz: 64 },
        { seed: seedB, cx: 64, cz: 1 }, { seed: seedB, cx: 64, cz: 126 },
        { seed: seedB, cx: 100, cz: 100 }, { seed: seedB, cx: 20, cz: 90 },
        { seed: seedB, cx: 90, cz: 20 }, { seed: seedB, cx: 12, cz: 12 },
    ];
    const plan = [];
    let bi = 0;
    for (let i = 0; i < a.length; i++) {
        plan.push(a[i]);
        if (i % 2 === 1 && bi < b.length) plan.push(b[bi++]);
    }
    while (bi < b.length) plan.push(b[bi++]);
    return plan;
}

function sha256(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

// Canonical geometry hash: order-independent over triangles, exact over
// vertex data. Allows the mesher to be restructured (loop order, batching)
// while pinning the produced geometry bit-for-bit per triangle.
function canonicalMeshHash(floats, stride) {
    const perTri = stride * 3;
    if (floats.length % perTri !== 0) return 'INVALID-LENGTH-' + floats.length;
    const tris = [];
    for (let i = 0; i < floats.length; i += perTri) {
        const parts = [];
        for (let j = 0; j < perTri; j++) parts.push(String(floats[i + j]));
        tris.push(parts.join(','));
    }
    tris.sort();
    return sha256(tris.join(';'));
}

function runPlan(worker, plan) {
    const results = [];
    for (const step of plan) {
        worker.context.onmessage({ data: { type: 'terrain', cx: step.cx, cz: step.cz, seed: step.seed, version: 2 } });
        const terrain = worker.messages.pop().message;
        worker.context.onmessage({ data: { type: 'mesh', cx: step.cx, cz: step.cz, seed: step.seed, version: 2, revision: 1, data: terrain.data.slice() } });
        const mesh = worker.messages.pop().message;
        results.push({ step, terrain: terrain.data, opaque: mesh.opaque, water: mesh.water });
    }
    return results;
}

function fingerprint(results) {
    return results.map(r => ({
        seed: r.step.seed, cx: r.step.cx, cz: r.step.cz,
        terrain: sha256(Buffer.from(r.terrain)),
        opaque: canonicalMeshHash(r.opaque, 9),
        water: canonicalMeshHash(r.water, 10),
    }));
}

function warmup(worker) {
    for (const seed of ['ratchet-seed-a', 'ratchet-seed-b']) {
        worker.context.onmessage({ data: { type: 'terrain', cx: 0, cz: 0, seed, version: 2 } });
        const terrain = worker.messages.pop().message;
        worker.context.onmessage({ data: { type: 'mesh', cx: 0, cz: 0, seed, version: 2, revision: 1, data: terrain.data.slice() } });
        worker.messages.pop();
    }
}

module.exports = { REPO_ROOT, loadWorker, buildPlan, sha256, canonicalMeshHash, runPlan, fingerprint, warmup };
