# Experiment journal — chunk pipeline throughput

| # | Hypothesis | Verdict | ms/chunk | Note |
| - | ---------- | ------- | -------- | ---- |
| 1 | Memoize mixSeed per (seed, purpose) in hash2D/hash3D | COMMIT | 233.405 | 935.764→233.405 (75%). Cache keyed by seed/purpose so two-seed interleaving stays correct. a9ef738 |
