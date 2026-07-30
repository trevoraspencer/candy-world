'use strict';
// Evaluation: correctness gate (golden fingerprints) + timed benchmark.
// HARNESS FILE — the optimizing agent must never edit anything in harness/.
//
// Usage:  node research/chunk-throughput/harness/eval.js
// Prints one JSON object. exit 0 = valid measurement, exit 1 = gate failure.
// Score: pipeline_ms_per_chunk (terrain generation + meshing). LOWER IS BETTER.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { REPO_ROOT, loadWorker, buildPlan, runPlan, fingerprint, warmup } = require('./shared.js');

const MAX_TIMED_WALL_MS = 90000; // stop adding reps past this wall-clock spend
const MAX_REPS = 5;
const MIN_REPS = 1;

function fail(reason, extra) {
    console.log(JSON.stringify(Object.assign({ valid: false, reason }, extra || {})));
    process.exit(1);
}

// Gate 0: syntax of every shipped script.
for (const file of fs.readdirSync(path.join(REPO_ROOT, 'js'))) {
    if (!file.endsWith('.js')) continue;
    try {
        execFileSync(process.execPath, ['--check', path.join(REPO_ROOT, 'js', file)], { stdio: 'pipe' });
    } catch (error) {
        fail('syntax-error', { file: 'js/' + file, detail: String(error.stderr || error.message).slice(0, 500) });
    }
}

// Gate 1: the worker contract tests still pass.
try {
    execFileSync(process.execPath, ['--test', path.join(REPO_ROOT, 'test', 'chunk-worker.test.js')], { stdio: 'pipe', cwd: REPO_ROOT });
} catch (error) {
    fail('chunk-worker-tests-failed', { detail: String(error.stdout || error.message).slice(0, 800) });
}

// Gate 2: golden fingerprints (terrain bytes exact, mesh geometry exact
// as an order-independent triangle set).
const golden = JSON.parse(fs.readFileSync(path.join(__dirname, 'golden.json'), 'utf8'));
const plan = buildPlan();
const checkWorker = loadWorker();
warmup(checkWorker);
const checkResults = runPlan(checkWorker, plan);
const observed = fingerprint(checkResults);
const mismatches = [];
for (let i = 0; i < golden.chunks.length; i++) {
    const want = golden.chunks[i], got = observed[i];
    for (const key of ['terrain', 'opaque', 'water']) {
        if (want[key] !== got[key]) mismatches.push({ seed: want.seed, cx: want.cx, cz: want.cz, field: key });
    }
}
if (mismatches.length) fail('golden-mismatch', { mismatches: mismatches.slice(0, 10), total: mismatches.length });

// Timed phase: fresh warmed worker per rep, median across reps.
const repTimes = [];
const started = Date.now();
for (let rep = 0; rep < MAX_REPS; rep++) {
    if (rep >= MIN_REPS && Date.now() - started > MAX_TIMED_WALL_MS) break;
    const worker = loadWorker();
    warmup(worker);
    const t0 = process.hrtime.bigint();
    runPlan(worker, plan);
    repTimes.push(Number(process.hrtime.bigint() - t0) / 1e6);
}
repTimes.sort((a, b) => a - b);
const median = repTimes[Math.floor(repTimes.length / 2)];
const perChunk = median / plan.length;

console.log(JSON.stringify({
    valid: true,
    score_pipeline_ms_per_chunk: +perChunk.toFixed(3),
    chunks_per_sec: +(1000 / perChunk).toFixed(2),
    chunks: plan.length,
    reps: repTimes.length,
    rep_ms: repTimes.map(v => +v.toFixed(1)),
}));
