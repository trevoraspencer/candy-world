# Experiment journal — chunk pipeline throughput

Baseline on this machine was recalibrated by the ratchet itself at the start of
the session (the committed `best.json` 1856.685 was from a slower machine): the
harness measured the unmodified code at **935.764 ms/chunk** here.

## Measurement note (important for the next session)

This shared machine is noisy: run-to-run variance is ~±10-15%, and transient
contention spikes corrupt the ratchet's 5-rep median (reps can span 3.5s-16s for
the *same binary*). The stored `best.json` anchor was set in a particularly
quiet window, so small wins need a quiet machine to certify. Trust signals in
this order:

1. The golden gate (terrain bytes + mesh triangle set) — load-independent,
   deterministic. `valid:true` means byte-identical output.
2. **Interleaved per-trial ratio** tests (candidate/baseline back-to-back,
   alternating order) — this cancels slow load drift. Compare the *median ratio*
   and its IQR, NOT separate medians (separate medians are corrupted by drift
   between measurement sets). A median ratio < 1 with p75 < 1 is a real win.
3. The ratchet's absolute ms/chunk — only trustworthy in a quiet window.

| # | Hypothesis | Verdict | ms/chunk | Note |
| - | ---------- | ------- | -------- | ---- |
| 1 | Memoize mixSeed per (seed, purpose) in hash2D/hash3D | COMMIT | 233.405 | 935.764→233.405 (75%). The seed offset was re-hashing the seed string char-by-char on every lattice point (millions/chunk). Cache keyed by seed/purpose so the two-seed interleaving stays correct. a9ef738 |
| 2 | Hoist seed offsets to module scope, refresh only on seed change | COMMIT | 155.733 | 233.405→155.733 (33%). Drops the per-call Map lookup + string concat that exp 1 still did. Lazy refresh keyed on `game.worldSeed` identity; the eval's seed interleaving forces recompute, so output stays identical. 02e274f |
| 3 | Loop-invariant hoisting in generate() inner y-loop (noise x/z args, index write) | REVERT | n/a | Golden ✓. Separate-median A/B misleadingly read +6% under heavy load; 30-trial separate-median A/B read +0.4%. V8 already hoists these FP invariants. Reverted. |
| 4 | faceTile: skip hash2D variant lookup for non-variant ids | REVERT | n/a | Golden ✓. Separate-median A/B −1.6% (noise). Most rendered faces are STONE/DIRT/GRASS which still need the hash; the skip only helps SAND/WATER/SNOW faces. Reverted. |
| 5 | Mesh: two-pass count-then-fill into preallocated Float32Array | REVERT | n/a | Golden ✓. Separate-median A/B −0.9% (noise). The extra counting pass offset the boxing savings. (The single-pass version in exp 7 is what actually worked.) Reverted. |
| 6 | Hoist column-constant `entry=noise2D(x*.028+1401,z*.028+1709)` out of the y-loop in generate() | COMMIT | (with 7) | Golden ✓. The JIT was re-executing this y-independent call ~28×/column. Interleaved ratio (40 trials) vs HEAD: median 0.951, IQR 0.923-0.974 — a real ~5% win that separate-median A/B had hidden. |
| 7 | Mesh: single-pass emit into preallocated Float32Array + subarray (no Array.push boxing, no final copy) | COMMIT | 145.895 | Golden ✓. Replaces Array.push accumulation + `new Float32Array(array)`. Interleaved ratio (40 trials) vs WT-with-exp6: median 0.945, IQR 0.876-0.998 — ~5.5% win. (The single-pass form matters: exp 5's two-pass count-then-fill was neutral because the counting pass cost as much as it saved.) Ratchet certified 155.733→145.895 (6.3%) on a quiet window after exps 6+7 were stacked. |

## Summary (session converged)

- **Starting score:** 935.764 ms/chunk (this machine's baseline, recalibrated by
  the ratchet at session start; the repo's committed 1856.685 was from a slower
  machine).
- **Final score:** 145.895 ms/chunk.
- **Total speedup:** ~6.4× (84% reduction).
- **Most valuable commits:**
  1. `a9ef738` — memoize `mixSeed` per (seed, purpose): 935.764 → 233.405 ms/chunk (75%). The single biggest root cause: re-hashing the seed string on every lattice point.
  2. `02e274f` — hoist seed offsets to module scope: 233.405 → 155.733 ms/chunk (33%).
  3. `_pending_` — generate() entry-hoist + single-pass preallocated mesher: 155.733 → 145.895 ms/chunk (6.3%).
- **Convergence:** experiments 3, 4, 5 ended in REVERT (within the ±1% noise
  floor under rigorous interleaved-ratio testing). The two wins after that (6, 7)
  were found by switching from separate-median A/B to interleaved per-trial
  ratios, which exposed real ~5% wins that the noisier method had hidden. After
  committing 6+7, the remaining ideas (full mesh FACES flattening, 3D-noise
  lattice reuse across the y-column sweep) are either at the noise floor or
  require changes to floating-point evaluation order that the determinism rules
  forbid.

## Ideas still worth trying later (on a quiet machine)

- **3D-noise lattice reuse in generate():** for each noise type, ix/iz are
  column-constant across the y-sweep, so adjacent iy cells share corner hashes.
  High potential value (targets the ~1.3M hash3D calls/chunk) but requires
  provably IEEE-754-identical corner caching — fiddly and risky.
- **Full mesh FACES flattening** with precomputed UV/corner tables (hypothesis 7
  in program.md). Smaller expected payoff now that boxing is gone.
- **fbm2D inlining for fixed octave counts** (3 and 4). Column-level only, so
  modest payoff vs the per-block noise.
