# Track 03 plan

## Computational and build harness

- [x] Implement SVG sampling contracts and stable node/edge relationships.
- [x] Implement R-tree lookup, polygon containment/intersection refinement, perimeter distances, and finite viewBox checks.
- [x] Supply negative fixtures for clipping, collisions, concave cutouts, missing endpoints, invalid dimensions, and endpoint drift.
- [x] Implement colour parsing/composition, relative luminance, and normal/large-text contrast requirements.
- [x] Implement actual esbuild artifact capture, integrity checks, eager closure measurement, and lazy-chunk verification.
- [x] Supply eager-transitive-import, artifact-tampering, and missing-baseline regression cases.
- [x] Record final computational/build test results and the aggregate delivery commit.

## Required browser acceptance

- [ ] Execute positive and negative geometry fixtures in a functioning Chromium runtime.
- [ ] Execute every eight-cell look/theme fixture and verify nonempty content, contrast, role, accessible names, and axe-core results.
- [ ] Execute hostile source cases under both `strict` and `loose` and retain observations.
- [ ] Run the same gates against a real newly generated Mermaid diagram and genuine baseline/candidate release builds.

Historical infrastructure checkpoint: this execution environment does not permit the process/socket operations needed for the live browser run. Browser tests are opt-in for local infrastructure runs; a skipped test is not acceptance. Preserve the failed launch evidence in the aggregate validation report.

## Production integration — 1 January 2027

The [current context](./carepath-production-20270101.md) resumes source
`1bf6d9851eb8b90faeec0e7c42e0c756839551c4` and its hosted infrastructure/grammar
qualification. Real renderer, registration and public-entry regressions are now
implemented. Current-source browser, bundle and receiving qualification remain
required before checking T03-09 or T03-10 complete.

## Exact commands

```bash
npm --prefix skills/mermaid-diagram-synthesizer test -- tests/geometry.test.ts tests/quality.test.ts
npm --prefix skills/mermaid-diagram-synthesizer run browser:install
RUN_BROWSER_TESTS=1 npm --prefix skills/mermaid-diagram-synthesizer test -- tests/quality.test.ts
```

The following captures the unmodified baseline before implementing a new diagram:

```bash
pnpm exec tsx skills/mermaid-diagram-synthesizer/scripts/capture-mermaid-bundle.ts \
  --root . --out conductor/.runtime/manual-baseline --report conductor/manual-baseline-report.json
```

After a real `carepath` implementation, configured browser/bundle manifest, and candidate build exist:

```bash
pnpm exec tsx skills/mermaid-diagram-synthesizer/scripts/verify-svg-geometry.ts \
  --root . --manifest packages/mermaid/src/diagrams/carepath/validation/manifest.json \
  --report conductor/carepath-geometry-report.json
pnpm exec tsx skills/mermaid-diagram-synthesizer/scripts/verify-quality-matrix.ts \
  --root . --manifest packages/mermaid/src/diagrams/carepath/validation/manifest.json \
  --report conductor/carepath-quality-report.json
```

<!-- conductor:atomic-tasks:start -->

## Atomic task contracts (independent checkout receipts)

These tasks are a finer-grained acceptance layer over the historical implementation plan.
The default `[ ]` does not invalidate already documented fixture checks; only a current
source-bound receipt can justify checking an atomic task off. Select the next ready task
with `python3 scripts/conductor-task.py --next`, implement only its allowed files,
and verify it via `--verify TASK_ID` before proceeding.

- [x] [T03-01 — Exact SVG coordinates and transform tests](../../tasks/T03-01.md) — `python3 scripts/conductor-task.py --verify T03-01`
- [x] [T03-02 — R-tree and polygon collision tests](../../tasks/T03-02.md) — `python3 scripts/conductor-task.py --verify T03-02`
- [x] [T03-03 — Endpoint error envelope](../../tasks/T03-03.md) — `python3 scripts/conductor-task.py --verify T03-03`
- [x] [T03-04 — WCAG contrast and compositing](../../tasks/T03-04.md) — `python3 scripts/conductor-task.py --verify T03-04`
- [x] [T03-05 — Real bundle provenance and lazy boundaries](../../tasks/T03-05.md) — `python3 scripts/conductor-task.py --verify T03-05`
- [ ] [T03-06 — Live Chromium geometry smoke](../../tasks/T03-06.md) — `python3 scripts/conductor-task.py --verify T03-06`
- [ ] [T03-07 — Eight-cell look/theme matrix](../../tasks/T03-07.md) — `python3 scripts/conductor-task.py --verify T03-07`
- [ ] [T03-08 — Adversarial XSS and prototype regression](../../tasks/T03-08.md) — `python3 scripts/conductor-task.py --verify T03-08`
- [ ] [T03-09 — Real carepath renderer and registration](../../tasks/T03-09.md) — `python3 scripts/conductor-task.py --verify T03-09`
- [ ] [T03-10 — Real baseline/candidate build and browser qualification](../../tasks/T03-10.md) — `python3 scripts/conductor-task.py --verify T03-10`

<!-- conductor:atomic-tasks:end -->
