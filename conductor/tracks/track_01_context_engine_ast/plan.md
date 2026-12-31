# Track 01 plan

## Bootstrap and extraction

- [x] Inspect the pinned Mermaid and Conductor source interfaces and manifests. Evidence: `conductor/ast-contracts.json` and `conductor/sources.md`.
- [x] Implement pinned submodule bootstrap, managed instruction pointers, and the current-plugin Gemini bridge. Evidence: `validation/context-engine.json`; two bootstrap runs preserved instructions and the exact submodule revision.
- [x] Implement live declaration extraction, derived theme properties, dependency declarations, and hashes. Evidence: 17 extracted contracts and 230 theme properties from the pinned source.
- [x] Verify shell syntax, Python compilation, JSON, and generated command TOML. Evidence: context/bootstrap validation report.
- [x] Exercise actual Git submodule creation with Mermaid's `.agents/` ignore rule; preserve the rule and force-add only the requested gitlink. Evidence: offline cached-submodule regression in `tests/context.test.ts`.

## Routing and structural checks

- [x] Implement all four topology routes, explicit ambiguity handling, source freshness checks, and per-stage context slices.
- [x] Implement mutable-state, JISON, colour, and global-query AST rules with positive and negative fixtures.
- [x] Enforce actual imported parser-helper calls and typed definition exports, including alias acceptance and shadow-binding rejection.
- [x] Run fifteen focused tests, including idempotence and alias/bypass cases. Evidence: `validation/context-engine.json`.
- [x] Run the complete router against the pinned Mermaid checkout with this project's real style guides overlaid; retain its scoped context as integration evidence.
- [x] Reconcile final aggregate type/test results and record the delivery commit.

## Exact verification commands

Run from repository root:

```bash
bash -n scripts/bootstrap-conductor.sh
python3 -m py_compile scripts/build-gemini-bridge.py
npm --prefix skills/mermaid-diagram-synthesizer test -- tests/context.test.ts
pnpm exec tsx skills/mermaid-diagram-synthesizer/scripts/extract-ast-contracts.ts \
  --root . --report conductor/context-contracts-report.json
pnpm exec tsx skills/mermaid-diagram-synthesizer/scripts/route-exemplar.ts \
  --root . --name carepath --spec 'A directed graph of labelled pathway steps' \
  --topology DirectedGraph --track conductor/tracks/context_smoke \
  --report conductor/context-route-report.json
```

Once the real `carepath` source exists, inspect it using:

```bash
pnpm exec tsx skills/mermaid-diagram-synthesizer/scripts/lint-diagram-ast.ts \
  --root . --name carepath --report conductor/carepath-ast-report.json
```

The context-only smoke path does not create or accept a production diagram track.

<!-- conductor:atomic-tasks:start -->

## Atomic task contracts (independent checkout receipts)

These tasks are a finer-grained acceptance layer over the historical implementation plan.
The default `[ ]` does not invalidate already documented fixture checks; only a current
source-bound receipt can justify checking an atomic task off. Select the next ready task
with `python3 scripts/conductor-task.py --next`, implement only its allowed files,
and verify it via `--verify TASK_ID` before proceeding.

- [x] [T01-01 — Native Conductor track discovery](../../tasks/T01-01.md) — `python3 scripts/conductor-task.py --verify T01-01`
- [x] [T01-02 — Atomic Gemini bridge preflight](../../tasks/T01-02.md) — `python3 scripts/conductor-task.py --verify T01-02`
- [x] [T01-03 — Bootstrap syntax and pin contract](../../tasks/T01-03.md) — `python3 scripts/conductor-task.py --verify T01-03`
- [x] [T01-04 — Install pinned Conductor in real Mermaid worktree](../../tasks/T01-04.md) — `python3 scripts/conductor-task.py --verify T01-04`
- [x] [T01-05 — Extract and hash live TypeScript contracts](../../tasks/T01-05.md) — `python3 scripts/conductor-task.py --verify T01-05`
- [x] [T01-06 — Route all spatial topologies](../../tasks/T01-06.md) — `python3 scripts/conductor-task.py --verify T01-06`
- [x] [T01-07 — AST anti-pattern and helper-call lint](../../tasks/T01-07.md) — `python3 scripts/conductor-task.py --verify T01-07`
- [x] [T01-08 — Context freshness and stage air-gap](../../tasks/T01-08.md) — `python3 scripts/conductor-task.py --verify T01-08`

<!-- conductor:atomic-tasks:end -->

## Installed acceptance — 31 December 2026

All eight atomic tasks passed in the authentic pinned Mermaid checkout.
See the [current receipt record](../../acceptance/20261231/README.md).
The retained earlier fixture evidence does not qualify a new production diagram.
