'use strict';
// One-time golden generator. Run ONLY from a known-correct revision.
// HARNESS FILE — the optimizing agent must never edit or re-run this.
const fs = require('node:fs');
const path = require('node:path');
const { loadWorker, buildPlan, runPlan, fingerprint, warmup } = require('./shared.js');

const worker = loadWorker();
warmup(worker);
const plan = buildPlan();
const results = runPlan(worker, plan);
const golden = { generatedAt: new Date().toISOString(), chunks: fingerprint(results) };
const out = path.join(__dirname, 'golden.json');
fs.writeFileSync(out, JSON.stringify(golden, null, 2) + '\n');
console.log('Wrote ' + out + ' with ' + golden.chunks.length + ' chunk fingerprints.');
