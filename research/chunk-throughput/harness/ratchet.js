'use strict';
// Ratchet: runs eval, compares against state/best.json, and decides.
// HARNESS FILE — the optimizing agent must never edit anything in harness/.
//
// Usage:  node research/chunk-throughput/harness/ratchet.js
// Verdicts (last line of output):
//   RATCHET: COMMIT  — gates pass, full test suite passes, score improved
//                      >= 3% vs best. best.json has been updated; commit now.
//   RATCHET: KEEP    — gates pass but improvement < 3%; do not commit.
//   RATCHET: REVERT  — a gate or the full test suite failed; revert the
//                      working tree to the last committed state.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { REPO_ROOT } = require('./shared.js');

const MIN_IMPROVEMENT = 0.03; // 3% required to advance the ratchet
const statePath = path.join(__dirname, '..', 'state', 'best.json');

const evalRun = spawnSync(process.execPath, [path.join(__dirname, 'eval.js')], { encoding: 'utf8' });
const lines = (evalRun.stdout || '').trim().split('\n');
let result = null;
try { result = JSON.parse(lines[lines.length - 1]); } catch (_) { /* fall through */ }
console.log(lines[lines.length - 1] || evalRun.stderr);

if (!result || !result.valid) {
    console.log('RATCHET: REVERT');
    process.exit(1);
}

const best = JSON.parse(fs.readFileSync(statePath, 'utf8'));
const score = result.score_pipeline_ms_per_chunk;
const improvement = (best.score_pipeline_ms_per_chunk - score) / best.score_pipeline_ms_per_chunk;
console.log(JSON.stringify({ best: best.score_pipeline_ms_per_chunk, candidate: score, improvement: +(improvement * 100).toFixed(2) + '%' }));

if (improvement < MIN_IMPROVEMENT) {
    console.log('RATCHET: KEEP');
    process.exit(0);
}

// Score improved — require the FULL test suite before accepting.
try {
    execFileSync(process.execPath, ['--test'], { stdio: 'pipe', cwd: REPO_ROOT });
} catch (error) {
    console.log('full-test-suite-failed: ' + String(error.stdout || error.message).slice(0, 800));
    console.log('RATCHET: REVERT');
    process.exit(1);
}

fs.writeFileSync(statePath, JSON.stringify({
    score_pipeline_ms_per_chunk: score,
    chunks_per_sec: result.chunks_per_sec,
    updatedAt: new Date().toISOString(),
}, null, 2) + '\n');
console.log('RATCHET: COMMIT');
