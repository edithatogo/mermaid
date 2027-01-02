# Track 02 plan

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

## Gate implementation

- [x] Define the adapter, plain-JSON snapshot, fixture, and manifest contracts in executable TypeScript.
- [x] Implement lexer validation and constructor-driven parser self-analysis without a second initialization call.
- [x] Implement independent-model checks, serialization, seven required feature cases, and deterministic token mutation.
- [x] Implement fresh/reused DB and asynchronous-interleaving checks, including accessibility metadata.
- [x] Implement process supervision and bounded termination for synchronous parser hangs.
- [x] Supply positive and negative regression fixtures for each acceptance class.
- [x] Record the final grammar regression run and aggregate delivery commit in the validation report.

## Historical manual production qualification

The `carepath-v0.md` contract defines the authorised production target.
Hosted run `53166687532` qualified all twelve T02 tasks at source
`842108e89f36bc0fdc6cc97d4660fff9fae9fd21`. The production suite passed 294 tests;
grammar analysis, fuzz and DB isolation passed with seed `20270101`, 1,000 valid
cases, 1,000 mutations and a maximum observed parse latency of 7.718088 ms
against the unchanged exclusive 15 ms ceiling. See the
[manual production checkpoint](../../acceptance/carepath-20270101/README.md).

The earlier local fuzz runs exceeded that ceiling and remain failed historical
attempts in [the dated implementation evidence](../../acceptance/t02-20270101/README.md).
Manual grammar qualification does not complete provider tasks T04-07–09.

- [x] Generate a real diagram parser using the actual Mermaid helper and a factory-bound DB.
- [x] Verify its adapter imports production code and independently constructs expectations.
- [x] Run all three gates against that diagram, retaining seed, counts, timing, location, and isolation evidence.
- [x] Run the diagram's own Vitest tests and repository TypeScript checks.

## Historical quality4 provider qualification

Native run `53185496284` accepted all twelve Track 02 tasks at
`031ca2280acb34db2d10986f07a89b50ec4dd523`. That checkpoint passed independent
production parser/DB tests, grammar analysis, 1,000 valid cases and 1,000
mutations in T02-12, with seed `20270101` and maximum observed parse latency 7.190061 ms
against the unchanged exclusive 15 ms ceiling. The controller also passed its
original seed `20261118` run, with maximum 8.093801 ms. The separate T04-08
six-gate CLI replay used seed `20261118` and reached a maximum 8.941782 ms;
all three retained production passes satisfied the same limit.

The [historical quality4 acceptance record](../../acceptance/reconciliation-20270101/README.md) binds the actual provider
sequence and all 39 installed receipts. Earlier manual and failed local results
above retain their original sources. The later documentation replay and
protected receiving remain separate.

## Historical Carepath quality5 production qualification

Native run `53233919341` accepted all twelve Track 02 tasks at
`11c7e48ecb8a6888e2685cc33a0e6db92f089cb7`. T02-12 used seed `20270101`, 1,000 valid
cases and 1,000 mutations; maximum observed parse time was 7.142048 ms.
The controller used seed `20261118` and reached 7.859523 ms. The independent
T04-08 six-gate replay used the same controller seed and reached 6.508777 ms.
All three passed the unchanged exclusive 15 ms ceiling. Controller diagram
tests passed 503 tests across 18 files. Isolation exercised 100 sequential and
50 asynchronously interleaved schedules in one V8 isolate; these finite checks
do not establish universal grammar correctness or parallel CPU execution.

The [quality5 acceptance](../../acceptance/quality5-20270102/README.md) binds the actual
provider and fresh 39-task receipt sequence. Earlier passes and failures above
retain their original sources. The later authored record replay, ordinary Mermaid
source receiving and protected rcagent receiving remain pending.

## Exact commands

Infrastructure fixtures, from the repository root:

```bash
npm --prefix skills/mermaid-diagram-synthesizer test -- tests/grammar.test.ts
pnpm exec tsx skills/mermaid-diagram-synthesizer/scripts/verify-grammar.ts \
  --root . \
  --manifest skills/mermaid-diagram-synthesizer/tests/fixtures/grammar/manifest.json --report grammar-analysis-report.json
pnpm exec tsx skills/mermaid-diagram-synthesizer/scripts/fuzz-grammar.ts \
  --root . \
  --manifest skills/mermaid-diagram-synthesizer/tests/fixtures/grammar/manifest.json --seed 20261118 --report grammar-fuzz-report.json
pnpm exec tsx skills/mermaid-diagram-synthesizer/scripts/verify-db-isolation.ts \
  --root . \
  --manifest skills/mermaid-diagram-synthesizer/tests/fixtures/grammar/manifest.json --report grammar-isolation-report.json
```

Production `carepath` qualification:

```bash
pnpm exec tsx scripts/conductor-gate-runner.ts --root . --name carepath --phase grammar \
  --manifest packages/mermaid/src/diagrams/carepath/validation/manifest.json \
  --report conductor/carepath-grammar-report.json
pnpm exec vitest run --config packages/mermaid/src/diagrams/carepath/validation/vitest.config.ts
pnpm exec tsc -p packages/parser/tsconfig.json --emitDeclarationOnly
pnpm exec tsc -p packages/mermaid/tsconfig.json --noEmit
pnpm exec tsc -p packages/mermaid/tsconfig.validation.json --noEmit
pnpm test:check:tsc
```

The standalone fixture gate demonstrates the harness, not a new Mermaid diagram.

<!-- conductor:atomic-tasks:start -->

## Atomic task contracts (independent checkout receipts)

These tasks are a finer-grained acceptance layer over the historical implementation plan.
The default `[ ]` does not invalidate already documented fixture checks; only a current
source-bound receipt can justify checking an atomic task off. Select the next ready task
with `python3 scripts/conductor-task.py --next`, implement only its allowed files,
and verify it via `--verify TASK_ID` before proceeding.

- [x] [T02-01 — Define production parser adapter contract](../../tasks/T02-01.md) — `python3 scripts/conductor-task.py --verify T02-01`
- [x] [T02-02 — Shadowed-token rejection](../../tasks/T02-02.md) — `python3 scripts/conductor-task.py --verify T02-02`
- [x] [T02-03 — LL(k) ambiguity rejection](../../tasks/T02-03.md) — `python3 scripts/conductor-task.py --verify T02-03`
- [x] [T02-04 — Structured error span enforcement](../../tasks/T02-04.md) — `python3 scripts/conductor-task.py --verify T02-04`
- [x] [T02-05 — Valid-input fuzz and semantic oracle](../../tasks/T02-05.md) — `python3 scripts/conductor-task.py --verify T02-05`
- [x] [T02-06 — Single-token mutation safety](../../tasks/T02-06.md) — `python3 scripts/conductor-task.py --verify T02-06`
- [x] [T02-07 — Bounded parser process supervisor](../../tasks/T02-07.md) — `python3 scripts/conductor-task.py --verify T02-07`
- [x] [T02-08 — Instance-scoped accessibility state isolation](../../tasks/T02-08.md) — `python3 scripts/conductor-task.py --verify T02-08`
- [x] [T02-09 — Real diagram tokens and lexer](../../tasks/T02-09.md) — `python3 scripts/conductor-task.py --verify T02-09`
- [x] [T02-10 — Real diagram CST parser and visitor](../../tasks/T02-10.md) — `python3 scripts/conductor-task.py --verify T02-10`
- [x] [T02-11 — Production DB and parser helper binding](../../tasks/T02-11.md) — `python3 scripts/conductor-task.py --verify T02-11`
- [x] [T02-12 — Qualify real diagram grammar and DB](../../tasks/T02-12.md) — `python3 scripts/conductor-task.py --verify T02-12`

<!-- conductor:atomic-tasks:end -->
