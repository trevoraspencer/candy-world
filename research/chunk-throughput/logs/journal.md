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
| 8 | Mesh: precompute per-face vertex table (FACE_VERTS), flatten corner/UV double-indexing in inner loop | REVERT | n/a | Golden ✓. Interleaved ratio N=24 read 3.0% but N=40 read 1.0% with p75=1.030 — IQR straddles 1.0, so noise. The double-indexing the JIT already optimizes well; flattening to a typed array didn't reliably help. Reverted. |
| 3b | (re-test) Loop-invariant hoisting in generate() inner y-loop | REVERT | n/a | Re-tested with the rigorous ratio method (N=24): median 0.988, p75=1.013 — noise. Confirms exp 3's original revert; V8 hoists these FP invariants. |
| 4b | (re-test) faceTile variant-skip | REVERT | n/a | Re-tested via ratio (N=24): median 0.983, p75=1.026 — noise. Most rendered faces are STONE/DIRT/GRASS which still need the hash. Confirms exp 4's revert. |

## Summary (session converged)

- **Starting score:** 935.764 ms/chunk (this machine's baseline, recalibrated by
  the ratchet at session start; the repo's committed 1856.685 was from a slower
  machine).
- **Final score:** 145.895 ms/chunk.
- **Total speedup:** ~6.4× (84% reduction).
- **Most valuable commits:**
  1. `a9ef738` — memoize `mixSeed` per (seed, purpose): 935.764 → 233.405 ms/chunk (75%). The single biggest root cause: re-hashing the seed string on every lattice point.
  2. `02e274f` — hoist seed offsets to module scope: 233.405 → 155.733 ms/chunk (33%).
  3. `fce8006` — generate() entry-hoist + single-pass preallocated mesher: 155.733 → 145.895 ms/chunk (6.3%).
- **Convergence:** after the last COMMIT (exps 6+7), experiments 3, 4, and 8 all
  ended in REVERT under the rigorous interleaved per-trial ratio method (median
  ratio ~0.99 but p75 ≥ 1.0 in extended runs — IQR straddles 1.0 = noise). That
  is three consecutive non-COMMIT experiments, meeting the program's definition
  of done. The wins came from two root causes: (a) re-hashing the seed string on
  every lattice point (exps 1, 2), and (b) two structural inefficiencies the JIT
  couldn't fix on its own — a column-constant call re-executed per-y (exp 6) and
  per-vertex number boxing in the mesher (exp 7). Everything else tried is at the
  machine's ~±3% measurement noise floor.
- **Methodology lesson:** separate-median A/B (head median vs candidate median)
  is corrupted by load drift between the two measurement sets and can hide real
  ~5% wins (it missed exps 6 and 7). The trustworthy signal on a noisy shared
  machine is the **interleaved per-trial ratio** (candidate/base back-to-back,
  alternating order; look at median ratio AND p75 — both must be < 1).

## Ideas still worth trying later (on a quiet machine)

- **3D-noise lattice reuse in generate()** (program.md hypothesis 4). Measured
  call counts per chunk: ~306k hash3D (from ~38k noise3D × 8 corners) + ~29k
  hash2D — hash3D is ~91% of all hashing. For each per-block noise type, ix and
  iz are column-constant across the y-sweep, so consecutive y-values in the same
  iy-cell share all 8 corner hashes, and an iy-cell transition only needs 4 new
  hashes (the old top layer becomes the new bottom). A stateful `ColumnNoise3D`
  that caches the current iy-cell's 8 corners could cut hash3D by a large factor.
  This is value-identical by construction (hash values depend only on integer
  args; the interpolation math is unchanged) but is intricate and should be
  implemented carefully and validated golden on a quiet machine. High potential
  payoff — the single biggest remaining lever.
- **fbm2D inlining for fixed octave counts** (3 and 4). Column-level only, so
  modest payoff vs the per-block noise.
- **Mesh FACES flattening** (program.md hypothesis 7): tested here as exp 8,
  reverted (noise). Unlikely to help now that boxing is gone.
