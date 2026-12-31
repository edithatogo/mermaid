# Track 02 plan

## Gate implementation

- [x] Define the adapter, plain-JSON snapshot, fixture, and manifest contracts in executable TypeScript.
- [x] Implement lexer validation and constructor-driven parser self-analysis without a second initialization call.
- [x] Implement independent-model checks, serialization, seven required feature cases, and deterministic token mutation.
- [x] Implement fresh/reused DB and asynchronous-interleaving checks, including accessibility metadata.
- [x] Implement process supervision and bounded termination for synchronous parser hangs.
- [x] Supply positive and negative regression fixtures for each acceptance class.
- [x] Record the final grammar regression run and aggregate delivery commit in the validation report.

## Production qualification

- [ ] Generate a real diagram parser using the actual Mermaid helper and a factory-bound DB.
- [ ] Verify its adapter imports production code and independently constructs expectations.
- [ ] Run all three gates against that diagram, retaining seed, counts, timing, location, and isolation evidence.
- [ ] Run the diagram's own Vitest tests and repository TypeScript checks.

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

After a real `carepath` implementation exists:

```bash
pnpm exec tsx scripts/conductor-gate-runner.ts --root . --name carepath --phase grammar \
  --manifest packages/mermaid/src/diagrams/carepath/validation/manifest.json \
  --report conductor/carepath-grammar-report.json
pnpm exec vitest run packages/mermaid/src/diagrams/carepath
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
- [!] [T02-05 — Valid-input fuzz and semantic oracle](../../tasks/T02-05.md) — `python3 scripts/conductor-task.py --verify T02-05`
- [!] [T02-06 — Single-token mutation safety](../../tasks/T02-06.md) — `python3 scripts/conductor-task.py --verify T02-06`
- [x] [T02-07 — Bounded parser process supervisor](../../tasks/T02-07.md) — `python3 scripts/conductor-task.py --verify T02-07`
- [x] [T02-08 — Instance-scoped accessibility state isolation](../../tasks/T02-08.md) — `python3 scripts/conductor-task.py --verify T02-08`
- [ ] [T02-09 — Real diagram tokens and lexer](../../tasks/T02-09.md) — `python3 scripts/conductor-task.py --verify T02-09`
- [ ] [T02-10 — Real diagram CST parser and visitor](../../tasks/T02-10.md) — `python3 scripts/conductor-task.py --verify T02-10`
- [ ] [T02-11 — Production DB and parser helper binding](../../tasks/T02-11.md) — `python3 scripts/conductor-task.py --verify T02-11`
- [ ] [T02-12 — Qualify real diagram grammar and DB](../../tasks/T02-12.md) — `python3 scripts/conductor-task.py --verify T02-12`

<!-- conductor:atomic-tasks:end -->
