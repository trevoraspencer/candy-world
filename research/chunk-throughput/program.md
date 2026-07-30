# Autoresearch program: chunk pipeline throughput

## Goal

Make Candy World's chunk pipeline — terrain generation plus meshing, exactly
as executed by `js/chunk-worker.js` — as fast as possible **without changing
its output in any way**. Every world must generate byte-for-byte identically
to today, and every mesh must contain exactly the same triangles.

This is the single highest-leverage performance surface in the game: the same
code runs inside the two browser Web Workers that stream the 2048×2048 world
around the player. At the measured baseline (~1.5 s per chunk) the world
visibly fails to keep up with travel. Every millisecond removed here is
directly felt as faster world loading on a laptop and on an iPad.

## Metric

- **Score:** `score_pipeline_ms_per_chunk` printed by
  `node research/chunk-throughput/harness/eval.js`
  — median wall-clock milliseconds to generate **and** mesh one chunk over a
  fixed 24-chunk, two-seed workload. **Lower is better.**
- The score is only meaningful when the eval prints `"valid": true`.
  An invalid run has no score; it is a failure to be reverted, not a data point.

## The loop (repeat until out of ideas or out of budget)

1. Pick ONE hypothesis (see backlog below, or invent your own).
2. Implement it in the allowed files only. Keep the diff as small as the idea
   allows.
3. Run `node research/chunk-throughput/harness/ratchet.js` and obey its verdict:
   - `RATCHET: COMMIT` → `git add -A && git commit` with a message of the form
     `perf(chunks): <what you did> — <old> → <new> ms/chunk`.
   - `RATCHET: KEEP` → the change is correct but not ≥3% faster. Either build
     on it toward something bigger or `git checkout -- js/` to discard it.
     Never commit a KEEP unless it is a stepping stone you will improve within
     the next two experiments.
   - `RATCHET: REVERT` → `git checkout -- js/` immediately. Record what broke
     in `logs/journal.md` so the idea is not retried blindly.
4. Append one line to `logs/journal.md`:
   `| <n> | <hypothesis> | <verdict> | <ms/chunk> | <note> |`
5. Go to 1.

Budget per experiment: **10 minutes** wall clock including the eval. If an
implementation is not eval-ready in ~7 minutes, revert and log it as
`too-big — split it` in the journal.

## Files you may edit

- `js/chunk-worker.js`
- `js/noise.js`
- `js/core.js` — **only** if the full test suite still passes; this file is
  shared with gameplay logic, so prefer the other two.

## Files you must NEVER touch

- Anything under `research/chunk-throughput/harness/` (the eval, the golden
  fingerprints, the ratchet).
- `research/chunk-throughput/state/best.json` by hand — only `ratchet.js`
  writes it.
- Anything under `test/` — the tests are the contract, not the workload.
- Every other file in the repository (`js/world.js`, `js/render.js`, HTML,
  CSS, workflows, deployment files, …). This loop is about the worker
  pipeline only.

## Hard rules

- No new dependencies, no package.json, no build step, no native code, no
  WASM. Plain JavaScript that a browser Web Worker can run via
  `importScripts` — the file must keep working when loaded by the real
  `Worker('js/chunk-worker.js')` with no DOM available.
- Do not special-case the benchmark seeds, coordinates, or chunk counts.
  Any optimization must apply to arbitrary seeds and coordinates. Hardcoding
  eval inputs is cheating and will be reverted by the human reviewing the log.
- Determinism traps to respect:
  - The worker receives `seed` **per message** and it can change between
    messages. Any cache keyed on the seed must be invalidated or keyed
    correctly when the seed changes (the eval interleaves two seeds
    specifically to catch this).
  - Do not reorder floating-point arithmetic inside the noise functions
    (`a + b*c` is not `b*c + a` in general once you refactor further).
    Value-identical refactors only: hoisting, memoizing pure calls, strength
    reduction that provably preserves IEEE-754 results, precomputation.
- Never edit the git history. Never force-push. Work only on the current
  branch.

## Hypothesis backlog (ranked, pre-validated where noted)

1. **Memoize `CandyCore.mixSeed` per (seed, purpose-string).** `hash2D` and
   `hash3D` currently call `mixSeed(game.worldSeed, 'terrain')` on *every
   invocation*, re-hashing the seed string character by character millions of
   times per chunk. Verified in a probe: outputs byte-identical, **3.0×
   speedup** from this alone. Cache must be keyed by seed (see traps).
2. **Hoist the seed offsets out of the hot loops entirely.** Once per
   `onmessage`, compute the 2D and 3D offsets and store them in module-scope
   variables consumed by `hash2D`/`hash3D`, refreshed whenever
   `game.worldSeed`/`generatorVersion` changes.
3. **Per-column memoization inside `generate()`.** `biome(x,z)` calls
   `coast(x,z)` and `height()` calls `coast()` again; `decorate`,
   `decorateProps` recompute `biome` per block. Compute coast/biome/height
   once per column into small arrays.
4. **Cheaper cave/ore gating.** The per-block `noise3D` calls (tunnel,
   detail, ores) dominate after the string hashing is gone. Skip ore noise
   for y-ranges where the ore cannot occur (already partly done), reuse
   shared lattice hashes between adjacent samples, or evaluate the 3D noise
   on a coarser lattice with exact per-block reproduction only where
   thresholds can be crossed — only if you can prove output-identical, e.g.
   by interval-bounding the interpolation.
5. **Mesh: replace `Array.push` + `new Float32Array(array)` with preallocated
   `Float32Array` and `subarray`/copy on emit.** ~63 ms/chunk today.
6. **Mesh: hoist `faceTile`'s `hash2D` variant call** — it is only needed for
   6 block families; skip the hash for every other id.
7. **Mesh: flatten the `FACES` iteration** (array-of-arrays with per-face
   destructuring) into straight-line code; precompute UV corner tables.
8. **`fbm2D` inlining for fixed octave counts** (3 and 4 are the only counts
   used in the worker path) — unroll and skip the accumulator division by a
   precomputed total.

## Journal

Keep `logs/journal.md` current — it is the memory of this program. Before
each session, reread it; do not repeat refuted hypotheses.

## Definition of done

The program has converged when three consecutive experiments end in KEEP or
REVERT with no COMMIT. At that point, write a summary block at the top of
`logs/journal.md`: starting score, final score, total speedup, and the three
most valuable commits by hash. Then stop.
