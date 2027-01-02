# Track 04 plan

## Skill and controller infrastructure

- [x] Implement the structured worker request/response contract and an explicit provider configuration path.
- [x] Implement complete-file validation, path ownership rules, symlink checks, and stale-content preconditions.
- [x] Implement automatic track creation, specification hashing, phase state transitions, attempt reports, and the repository lock.
- [x] Implement sequential gate execution and matching report/exit checks.
- [x] Implement bounded repairs, blocked records, phase commit scope, context refresh, and archive workflow.
- [x] Finalize and independently exercise the repository skill against a representative request.
- [x] Record controller regression results and the aggregate delivery commit.

## End-to-end acceptance

- [x] Configure an actual authorized synthesis provider and record the chosen model/worker identity.
- [x] Produce a new complete Mermaid diagram using the production helper and same-instance parser/DB binding.
- [x] Pass grammar, fuzz, isolation, diagram tests, configuration generation, repository type checks, and actual build gates.
- [x] Pass actual Chromium geometry, all eight matrix cells, security, accessibility, and bundle checks.
- [x] Verify the phase commit chain, completed registry record, and archived evidence.

Historical infrastructure limits: no synthesis credentials or provider-backed end-to-end run are supplied with the infrastructure. The runtime's live browser limitation also prevents final diagram acceptance here. Both conditions remain visible instead of being recorded as successful phases.

## Reconciled installed acceptance

Native run `53185496284` accepted installed tasks T04-01–09 at
`031ca2280acb34db2d10986f07a89b50ec4dd523` with all 39 installed tasks passing.
The actual `/root/quality4_provider` response adopted 17 reviewed reconciled
files unchanged. All ten ordered gates, the original specification and
five-attempt phase budget, phase ancestry and archive were verified. The
[acceptance record](../../acceptance/reconciliation-20270101/README.md) binds the genuine provider envelope,
original runtime artifact and current source.

This track remains `in_progress` overall: T04-10–12 are pending portable-overlay
contracts outside the installed profile. Completion of the later documentation
replay and protected source/rcagent receiving has separate evidence.

## Exact commands

```bash
npm --prefix skills/mermaid-diagram-synthesizer run typecheck
npm --prefix skills/mermaid-diagram-synthesizer test
```

With the overlay committed in a clean Mermaid worktree and a provider configured:

```bash
pnpm exec tsx skills/mermaid-diagram-synthesizer/scripts/orchestrate-diagram.ts \
  --root . --name carepath --topology DirectedGraph \
  --spec 'Create a directed clinical pathway graph with labelled steps, directed transitions, accessibility title and description, and quoted Unicode labels.'
```

Use the exact original specification and the track identifier recorded by that command when resuming with `--resume`. No default credential, guessed model name, or synthetic response is accepted as a provider configuration.

<!-- conductor:atomic-tasks:start -->

## Atomic task contracts (independent checkout receipts)

These tasks are a finer-grained acceptance layer over the historical implementation plan.
The default `[ ]` does not invalidate already documented fixture checks; only a current
source-bound receipt can justify checking an atomic task off. Select the next ready task
with `python3 scripts/conductor-task.py --next`, implement only its allowed files,
and verify it via `--verify TASK_ID` before proceeding.

- [x] [T04-01 — Validate acyclic atomic task catalog](../../tasks/T04-01.md) — `python3 scripts/conductor-task.py --verify T04-01`
- [x] [T04-02 — Execute task verifier fail-closed](../../tasks/T04-02.md) — `python3 scripts/conductor-task.py --verify T04-02`
- [x] [T04-03 — Synchronize per-task agent pages](../../tasks/T04-03.md) — `python3 scripts/conductor-task.py --verify T04-03`
- [x] [T04-04 — Bound worker response and file mutation](../../tasks/T04-04.md) — `python3 scripts/conductor-task.py --verify T04-04`
- [x] [T04-05 — Resume exact failed stage](../../tasks/T04-05.md) — `python3 scripts/conductor-task.py --verify T04-05`
- [x] [T04-06 — Reject incomplete gate sequences](../../tasks/T04-06.md) — `python3 scripts/conductor-task.py --verify T04-06`
- [x] [T04-07 — Verify provider and browser preflight](../../tasks/T04-07.md) — `python3 scripts/conductor-task.py --verify T04-07`
- [ ] [T04-08 — Run provider-backed sequential synthesis](../../tasks/T04-08.md) — `python3 scripts/conductor-task.py --verify T04-08`
- [ ] [T04-09 — Archive and publish acceptance evidence](../../tasks/T04-09.md) — `python3 scripts/conductor-task.py --verify T04-09`
- [ ] [T04-10 — Enforce pinned CI integration without skipped browser tests](../../tasks/T04-10.md) — `python3 scripts/conductor-task.py --verify T04-10`
- [ ] [T04-11 — Install regression tests and isolate overlay-only tasks](../../tasks/T04-11.md) — `python3 scripts/conductor-task.py --verify T04-11`
- [ ] [T04-12 — Reconcile complete SHA-256 overlay source manifest](../../tasks/T04-12.md) — `python3 scripts/conductor-task.py --verify T04-12`

<!-- conductor:atomic-tasks:end -->
