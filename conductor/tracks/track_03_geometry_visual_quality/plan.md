# Track 03 plan

## Current qualified Usecase checkpoint

Native run `53319876297` verified all 39 installed tasks at source `c10f6514762ce7debdadac62f5f8052945245b85`
(tree `ddf224648d250c72da1c66a7a07ab701ac88d88e`) and passed independent archive admission.
T02-09–12, T03-09–10 and T04-07–09 are complete against that exact checkpoint.
The original 30 infrastructure tasks and all earlier successes and failures remain preserved.

Actual provider phase acceptance remains bound to run `53306564930` and the unchanged
Usecase archive. This fresh run is a completed-checkpoint replay; it did not call a provider.
Track 04 remains in progress for portable-overlay tasks T04-10–12.

Qualified native checkpoint only; this later record commit, protected Mermaid receiving and the rcagent gitlink require separate current checks.

[Source-bound acceptance evidence](../../acceptance/usecase-receiving-20270102/canonical-closeout-20270103/README.md)

## Computational and build harness

- [x] Implement SVG sampling contracts and stable node/edge relationships.
- [x] Implement R-tree lookup, polygon containment/intersection refinement, perimeter distances, and finite viewBox checks.
- [x] Supply negative fixtures for clipping, collisions, concave cutouts, missing endpoints, invalid dimensions, and endpoint drift.
- [x] Implement colour parsing/composition, relative luminance, and normal/large-text contrast requirements.
- [x] Implement actual esbuild artifact capture, integrity checks, eager closure measurement, and lazy-chunk verification.
- [x] Supply eager-transitive-import, artifact-tampering, and missing-baseline regression cases.
- [x] Record final computational/build test results and the aggregate delivery commit.

## Required browser acceptance

- [x] Execute positive and negative geometry fixtures in a functioning Chromium runtime.
- [x] Execute every eight-cell look/theme fixture and verify nonempty content, contrast, role, accessible names, and axe-core results.
- [x] Execute hostile source cases under both `strict` and `loose` and retain observations.
- [x] Run the same gates against the real manually implemented Carepath diagram and genuine baseline/candidate release builds.

Historical infrastructure checkpoint: this execution environment does not permit the process/socket operations needed for the live browser run. Browser tests are opt-in for local infrastructure runs; a skipped test is not acceptance. Preserve the failed launch evidence in the aggregate validation report.

## Historical manual production integration — 1 January 2027

The [production context](./carepath-production-20270101.md) retains the continuation
from source `1bf6d9851eb8b90faeec0e7c42e0c756839551c4` and every later failed
attempt. Hosted run `53166687532` qualified all ten T03 tasks at
`842108e89f36bc0fdc6cc97d4660fff9fae9fd21`, including the renderer, registration,
native public-entry regressions, actual Chromium and real release builds.

The [manual production checkpoint](../../acceptance/carepath-20270101/README.md)
retains all four geometry fixtures and all 32 cells (four fixtures, two looks,
four themes), with zero diagnostics or violations. Minimum computed contrast
was 7.867507:1. Eager bundle bytes increased from 754,827 to 755,316: 489 added
bytes against the unchanged strict 500-byte limit. T03-09 and T03-10 are complete
for that source. The later checkpoint commit and downstream rcagent receiving
require their own exact-source checks; provider tasks T04-07–09 remain separate.

## Historical quality4 provider qualification

Native run `53185496284` accepted all ten Track 03 tasks at
`031ca2280acb34db2d10986f07a89b50ec4dd523`. Chromium 159.0.8154.6 passed eight
production geometry fixtures and all 64 look/theme/fixture cells, with zero
axe violations and minimum computed contrast 10.177451:1. Twelve finite
strict/loose rendering cases and two configuration checks passed. Exact
visible label expectations and the unchanged geometry/contrast limits remain.

The quality4 controller baseline comparison is 755,074 → 755,325 eager bytes
(251 added). The separately retained original-programme comparison is
754,827 → 755,325 (498 added); both satisfy the unchanged exclusive 500-byte
limit. These baselines remain distinct. Axe colour-contrast incompleteness is
recorded alongside the passing independent computed-contrast check.

See the [historical quality4 acceptance record](../../acceptance/reconciliation-20270101/README.md) for source bindings,
original artifacts and the remaining later-documentation/receiving boundaries.

## Historical Carepath quality5 production qualification

Native run `53233919341` accepted all ten Track 03 tasks at
`11c7e48ecb8a6888e2685cc33a0e6db92f089cb7`. Actual Chromium 159.0.8154.6 passed all eight
geometry fixtures and 64 look/theme/fixture cells with exact visible labels,
zero axe violations and minimum independently computed contrast 10.177451:1.
Axe `color-contrast` remained incomplete. Fourteen finite strict/loose render
cases and two configuration checks passed; the previous six inputs remain covered.
The unchanged endpoint tolerance is 2 CSS pixels; normal/large-text contrast
thresholds remain 4.5:1 and 3:1.

Captured eager bytes are 755,074 → 755,325 (+251) against the controller adoption
baseline and 754,827 → 755,325 (+498) against the distinct original programme
baseline. Both satisfy the unchanged exclusive 500-byte limit. Independent
review verified the captured import graph and tracked Git inputs; dependency
and generated-parser inputs remain native captured hashes, without a new build.

The [quality5 acceptance](../../acceptance/quality5-20270102/README.md) retains the original
artifact, component-audit limits and source bindings. The later authored record
replay, ordinary Mermaid source receiving and protected rcagent receiving remain pending.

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
- [x] [T03-06 — Live Chromium geometry smoke](../../tasks/T03-06.md) — `python3 scripts/conductor-task.py --verify T03-06`
- [x] [T03-07 — Eight-cell look/theme matrix](../../tasks/T03-07.md) — `python3 scripts/conductor-task.py --verify T03-07`
- [x] [T03-08 — Adversarial XSS and prototype regression](../../tasks/T03-08.md) — `python3 scripts/conductor-task.py --verify T03-08`
- [x] [T03-09 — Real usecase renderer and registration](../../tasks/T03-09.md) — `python3 scripts/conductor-task.py --verify T03-09`
- [x] [T03-10 — Real baseline/candidate build and browser qualification](../../tasks/T03-10.md) — `python3 scripts/conductor-task.py --verify T03-10`

<!-- conductor:atomic-tasks:end -->
