# Automated gate workflow

## States

| Marker | Meaning                                                                              |
| ------ | ------------------------------------------------------------------------------------ |
| `[ ]`  | Pending; acceptance has not run or is not yet satisfied.                             |
| `[~]`  | In progress.                                                                         |
| `[x]`  | Required evidence passed and the corresponding work was recorded in version control. |
| `[!]`  | Blocked by a recorded failure or missing execution dependency.                       |

Infrastructure plans distinguish implementation artifacts and local fixture tests from acceptance of a real generated diagram. The registry and metadata must not collapse those into one completion claim.

## One-task-at-a-time agent workflow

The four infrastructure tracks now have 42 independently scoped, test-first task
contracts. The canonical machine-readable dependency graph is
`conductor/task-catalog.json`; `conductor/tasks/README.md` is the starting point
for a limited-context implementation agent. Never infer completion from the
historical track-level `[x]` or from a fixture-only gate.

Run `python3 scripts/conductor-task.py --check`, then `--next`. Read only the
selected task page, its listed inputs and style guides. Create a failing
regression in the declared edit scope; implement the smallest change; execute
its listed checks; then call `--verify Txx-yy`. If its source-bound receipt
passes, continue to the next task. If the owned output is absent, the check
reports skipped tests or a prerequisite is unavailable, leave the task pending
and record the blocker. An upstream repository, browser or synthesis backend
cannot be substituted with a mock for production acceptance.

The runner records SHA-256 for inputs and owned outputs and invalidates a prior
pass if any bytes change. When two sequential tasks legitimately modify a
shared file, rerun affected earlier checks before treating dependent results
as current. Never amend source, dependency versions, or test expectations just
to make an acceptance gate exit zero. For a complete, accepted production
diagram, also require `scripts/verify-production-acceptance.py --diagram <id>`.

`RUN_BROWSER_TESTS=1` is mandatory for task-scoped browser test cases. The
executor refuses zero-pass and skipped browser checks, even when the test
framework itself exits zero. All shell command arrays are allowlisted;
there is no shell interpolation or unconstrained execution hook.

## Preflight

Read `conductor/index.md`, the stack, the current track, and the applicable guides. Require a real Mermaid checkout, installed repository/harness dependencies, a clean worktree for automatic phase commits, and a configured synthesis provider before expecting synthesis. Preserve unrelated work; do not stash, reset, or commit it automatically.

The controller creates a repository lock and a new track with the original specification hash. It checks source-derived contracts and captures an unmodified baseline bundle before adding a diagram. Resume uses the original diagram name, exact specification, and recorded track identifier.

## Execution

1. Mark the phase in progress and write metadata before beginning work.
2. Construct its designated context slice and include the last failed gate diagnostics.
3. Validate complete proposed files, permitted paths, and previous-content hashes before applying them.
4. Run required gates in order. Stop a gate sequence at its first failure and retain its report.
5. Repair within the five-attempt phase budget. Do not suppress checks, reduce generated-case counts, raise timing/bundle limits, or substitute a mock parser for production.
6. Mark the phase verified only when every required gate produced a passing report and its process returned the matching success exit code.
7. Commit only the phase's authorized files using `conductor(track): task`, then continue automatically.

Routine phase-confirmation questions from the generic upstream Conductor skills are replaced by these deterministic gates. Existing access controls still apply.

## Running the controller

The following is a complete example command for creating a new `carepath` diagram track; it is not a claim that this diagram already exists in the overlay:

```bash
pnpm exec tsx skills/mermaid-diagram-synthesizer/scripts/orchestrate-diagram.ts \
  --root . \
  --name carepath \
  --topology DirectedGraph \
  --spec 'Create a directed clinical pathway graph with labelled steps, directed transitions, accessibility title and description, and quoted Unicode labels.'
```

The controller automatically creates the track and artifacts, drives all four stages, runs repository integration checks, and records verified phase commits. There is no separate requirement to run `/conductor:newTrack` first.

## Running gates directly

After a `carepath` implementation and its validation manifest exist, this invokes the complete acceptance sequence and writes its report:

```bash
pnpm exec tsx scripts/conductor-gate-runner.ts \
  --root . \
  --name carepath \
  --phase all \
  --manifest packages/mermaid/src/diagrams/carepath/validation/manifest.json \
  --report conductor/carepath-gate-report.json
```

The gate runner accepts `grammar`, `layout`, `quality`, or `all`. The controller also runs config generation, repository type checks, diagram tests, and actual builds. Direct gate invocation does not replace those integration requirements.

## Blocked execution

The gate report uses `pass`, `fail`, or `blocked`. Individual gate CLI exit codes are respectively 0, 1, and 2. Preserve diagnostics and failed attempt reports. Missing providers, unavailable Chromium, missing baseline artifacts, unsupported geometry, and exhausted repair budgets are explicit blockers.

A blocker record is a valid execution outcome, not track acceptance. Preserve generated work and report the failed command and conditions needed to resume. Never mark a skipped browser test as a passing matrix.

## Completion and archive

After all required phases pass, refresh AST contracts, synchronize the registry and capability record, and archive the complete diagram track under `conductor/tracks/archive/`. Retain its original specification, attempts, reports, and commit references. Do not delete evidence. The archive step is part of the user-authorized workflow and does not need another routine confirmation.

The generated bridge exposes `/conductor:status`, `/conductor:implement`, `/conductor:review`, `/conductor:revert`, `/conductor:newTrack`, and `/conductor:setup` through the current upstream skills. Reverts use recorded commits and preserve unrelated work; they are never implemented as an automatic destructive reset.
