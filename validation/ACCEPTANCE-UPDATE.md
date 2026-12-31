# Conductor acceptance hardening and sequential execution

**Assessment:** 18 November 2026 (Australia/Brisbane). This report documents work in the **portable Mermaid Conductor overlay**, not installation into a writable Mermaid monorepo or production acceptance of a generated diagram.

## Verified outcome

- The native Conductor registry uses upstream-compatible `- [ ] **Track: ...**` entries. Dynamic diagram tracks use the same format, and a blocked diagram is not marked completed.
- Bootstrap retains the exact pinned upstream Conductor submodule contract and preflights all six skill sources and existing managed-file destinations before changing the Gemini bridge. Existing `AGENTS.md` and `GEMINI.md` are preserved.
- `scripts/conductor-doctor.py --mode overlay` returns `prepared` with zero diagnostics; `--mode installed` correctly returns **blocked** because this overlay is not a Mermaid checkout. The latter is the correct authority for validating an actual installation.
- Four Conductor tracks now reference **39 atomic task instructions** in `conductor/tasks/Txx-yy.md`, with dependencies, owned files, prerequisites, test-first commands, exact checks, success and failure criteria. `conductor/task-catalog.json` is the machine-readable DAG; `scripts/generate-task-pages.py --check` confirms plan/page consistency.
- `scripts/conductor-task.py` safely runs task checks using allowlisted argv and a timeout. Receipts bind to task definitions, input hashes, output hashes, dependencies, exit codes and diagnostics. `--next` includes an unimplemented task even when its owned output does not yet exist, while missing prerequisites remain blocked. Revisions invalidate previous receipts; no shell execution, skipped browser tests or inferred passes are accepted.
- `scripts/acceptance-preflight.py` checks checkout, installed plugin/bridge, dependencies, executable toolchain, exact synthesis-provider interface and a real Chromium smoke test when prerequisites exist. It does **not** call readiness acceptance.
- `scripts/verify-production-acceptance.py` independently checks a real archived diagram track, phase commit objects, every ordered gate, matrix fixtures, security outcomes, bundle deltas, source artifacts and current build snapshot hashes. It fails on missing/invalid evidence, malformed JSON objects, mutated artifacts and non-finite bundle deltas. Synthetic fixtures test the auditor's logic, **not** real production proof.

## Executed acceptance and task evidence

| Command/gate | Result | Recorded evidence |
| --- | --- | --- |
| `python3 -m unittest discover -s tests -v` | **34 passed, 0 failures** | `validation/acceptance-python-tests.log` |
| `python3 scripts/conductor-task.py --check` | **Valid**, 39 task contracts | CLI execution |
| `python3 scripts/generate-task-pages.py --check` | **Current**, 39 task pages | CLI execution |
| `python3 scripts/conductor-doctor.py --mode overlay` | **Prepared**, zero diagnostics | CLI execution |
| `bash -n scripts/bootstrap-conductor.sh` | **Passed** | Shell syntax check |
| `python3 -m py_compile scripts/*.py` (project scripts) | **Passed** | Python compilation |
| Atomic tasks `T01-01`, `T01-02`, `T01-03` | **Passed** | Source-bound local receipts and `atomic-task-execution.json` |
| Atomic tasks `T04-01`, `T04-02`, `T04-03` | **Passed** | Source-bound local receipts and `atomic-task-execution.json` |
| Atomic task `T01-04` | **Blocked**, not passed | Mermaid checkout, registered gitlink, installed plugin absent |
| `python3 scripts/conductor-doctor.py --mode installed` | **Blocked** as required | `validation/acceptance-installed-doctor.json` |
| `python3 scripts/acceptance-preflight.py --diagram carepath` | **Blocked** as required | `validation/acceptance-preflight.json` |
| `python3 scripts/verify-production-acceptance.py --diagram carepath` | **Blocked** as required | `validation/final-admission.json` |

**Current acceptance count:** 6/39 atomic tasks have passing, current-checkout receipts; 33 remain unverified or blocked. The previously delivered harness ran **71 unit/integration cases successfully and skipped three Chromium integration cases** in its prior development environment. Those TypeScript results were **not rerun in this isolated runtime**, which lacks the cached harness dependencies and `pnpm`. Do not aggregate the two suites as a new single acceptance run.

## Exact remaining execution boundary

1. A *writable actual Mermaid checkout* is required; the GitHub connector has read access to `mermaid-js/mermaid`, but the connected account has no push access to that upstream repository and no accessible `edithatogo/mermaid` fork was identified. This local overlay does not mutate upstream source. Apply the overlay non-destructively to an authorized clone before treating `--mode installed` as relevant.
2. This runtime has Node v22.16.0 and `/usr/bin/chromium`, but no `pnpm` executable and no populated harness `node_modules`; `npm ci --offline` could not resolve its pinned cached dependency. Chromium's direct headless probe did not complete here. Production Playwright, geometry, accessibility, XSS and look/theme gates therefore **have not passed**.
3. No authorized synthesis backend (`GEMINI_API_KEY` plus valid model, or a valid configured `CONDUCTOR_WORKER_COMMAND`) was present during this work. No real `carepath` diagram was generated, built, or qualified; the production checker rightly reports no archived accepted track and missing source artifacts.
4. The actual target Mermaid release build and repository CI, generated parser fuzzing, 8-way browser matrix, security cases, lazy bundle budget and end-to-end archive verification must run in the writable target with installed dependencies. Do not mark these complete on the strength of mocked/fixture test results.

## Reproducible next independent actions

```bash
# After applying this overlay to a writable Mermaid checkout and installing dependencies:
python3 scripts/conductor-doctor.py --mode installed
python3 scripts/conductor-task.py --check
python3 scripts/conductor-task.py --next
# Follow the named task's source-scoped instructions and verified dependencies.
python3 scripts/conductor-task.py --verify T01-04

# With a configured authorized synthesis backend:
python3 scripts/acceptance-preflight.py --diagram carepath
pnpm exec tsx skills/mermaid-diagram-synthesizer/scripts/orchestrate-diagram.ts \
  --root . --name carepath --topology DirectedGraph \
  --spec 'Clinical pathway nodes, Unicode labels, directed transitions, title and description.'
python3 scripts/verify-production-acceptance.py --diagram carepath
```

The targeted named `carepath` diagram is a specified acceptance example and is **not** an already implemented production diagram. Source-bound receipts are local, live execution evidence (under the ignored `conductor/.runtime/` folder); they are not shipped as universal pass tokens in a portable overlay.
