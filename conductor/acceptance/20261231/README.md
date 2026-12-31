# Installed workspace acceptance — 31 December 2026

## Thirty-task hosted milestone and environment integration

At `0bc01776347881aeb676cdcae65990bca40575bd`,
[installed acceptance 52974357258](https://github.com/edithatogo/mermaid/actions/runs/52974357258)
passed **all 30 provider-independent task contracts**, with fresh receipts,
**88 Chromium-inclusive harness tests and zero skips**, 57 Python regressions,
and the canonical Mermaid build and built-package type check.
[Full lint](https://github.com/edithatogo/mermaid/actions/runs/52974357289) passed.
The [actual artifacts](hosted/52974357258/README.md) retain that source checkpoint.

The separate upstream Unit Tests workflow discovered the seven isolated harness
files under its JSDOM configuration and failed those files. Its 400 executed
upstream test files passed. The following integration repair assigns the harness
only to its existing Node/Chromium workflow and aligns that workflow's triggers
with upstream Unit Tests. A before/after discovery comparison retains **all 401
upstream files** and removes exactly the seven harness files from the wrong
environment. The harness's 88 tests and zero-skip requirement remain unchanged.
The [failed upstream log and discovery evidence](hosted/52974357324/README.md)
are retained; the subsequent source still requires its own hosted verification.

## Initial local execution checkpoint

**T01-04 is complete in an authentic Mermaid checkout. All eight Track 01
contracts pass. Twenty-five of the 42 original atomic tasks have current passing
receipts at the original prepublication checkpoint.** The source base is Mermaid
`7a027f757cbecf87d93cb7da591506b66f6f134d`; the real nested Conductor submodule
is `6e8f9a860bcdd6a2c423473c12e745200688c633` from its official upstream.

The [machine-readable summary](acceptance.json), [freshness check](task-status.json),
[installed doctor](installed-doctor.json) and [individual receipts](task-receipts/)
retain the actual commands, declared file hashes, dependency receipts and results.
Process logs are stored as JSON envelopes with their exact original text and SHA-256,
including original whitespace. These are execution evidence from this checkout. They are not portable runtime
receipts for a different clone; receiving checkouts must reverify their own inputs.

| Track                           | Current passing tasks   | Remaining boundary                                                                                                       |
| ------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Context engine and installation | T01-01–08: 8            | Track 01 infrastructure accepted                                                                                         |
| Grammar harness                 | T02-01–04, T02-07–08: 6 | T02-05 failed its latency limit; T02-06 is dependent; real diagram implementation and qualification remain open          |
| Geometry and visual quality     | T03-01–05: 5            | Three actual browser tasks and two production-diagram tasks remain open                                                  |
| Task and skill orchestration    | T04-01–06: 6            | Provider preflight, synthesis and final production archive remain open; T04-10–12 belong to the portable overlay profile |

## Repair and requalification checkpoint

The [repair qualification](requalification/README.md) retains a fresh execution
after the first hosted run exposed a browser-loader defect and repository lint
identified missing harness project coverage. Twenty-five atomic tasks again
passed with current source hashes. T02-05 failed at 18.734 ms against the unchanged
exclusive 15 ms parse limit; T02-06 remains blocked by that prerequisite. The
original timing failure below remains part of the record.

The loader now sends a native import expression to the browser. Five real-module
VM regression cases failed before the repair and passed afterward; these are
distinct from the still-required live Chromium cases. Harness lint now uses its
actual TypeScript projects and retains the existing rules. The hosted lint job
installs the harness's separate locked dependencies before checking its imports.
The [behavior review](lint-behavior-review.md) and
[source-integrity review](repair-review.md) record the inspected boundaries.

Fresh Python regressions passed all 56 tests, and repository-wide Prettier passed.
The actual Mermaid release build passed via `node --import tsx .esbuild/build.ts`.
Config generation, direct declaration compilation of all seven packages, and
the out-of-tree built-tarball TypeScript check also passed. Exact process logs
are retained under `logs/`; these standard-loader executions are not relabelled
as successful local invocations of the socket-restricted `tsx` CLI.

Hosted attempt `52968156448` installed and executed actual Chromium, then failed
three browser tests with the host-bundler import helper error. Its original
artifacts remain under [hosted/52968156448](hosted/52968156448/). The repair still
requires its own hosted full lint, browser, build and task results. The workflow
retains all 30 task outcomes, including dependent blocks, and accepts only 30
fresh passing receipts.

## Hosted execution and test-summary repair

On commit `c5437a2f5f0f4b075f5b4d91d2c4ed223e590021`,
[hosted run 52972844172](https://github.com/edithatogo/mermaid/actions/runs/52972844172)
passed **all 88 harness tests with actual Chromium and zero skipped cases**, the
canonical Mermaid build and built-package type check, and **27 of 30** atomic
task contracts. T02-05 and T02-06 passed on that runner; both earlier local timing
failures remain retained. The separate
[full lint run](https://github.com/edithatogo/mermaid/actions/runs/52972844151)
also passed, including config synchronization, cycles and documentation.

T03-06's two browser invocations each exited zero with eight passing tests, but
its receipt reader failed to recognize the terminal-coloured summary. T03-07
and T03-08 consequently remained blocked. The full run is correctly retained as
failed; [its actual artifacts](hosted/52972844172/README.md) were not rewritten.

The subsequent admission repair removes display-only colour sequences from a
separate parsing view while retaining exact stdout/stderr in receipts. It counts
test summaries, so a passing test file cannot satisfy a zero-test run, and rejects
failed, skipped, pending and todo counts. The discriminating regression failed
before the repair; all **57 Python tests** passed afterward. Red and green logs
are retained under `logs/`. The new source still requires fresh hosted task
receipts; the prior 27 passes are not relabelled as a new 30-task acceptance.

## What changed

The recovered complete plan, 42 task pages, scripts, isolated TypeScript harness
and historical evidence are installed alongside genuine pinned Mermaid source.
The bootstrap creates the actual upstream Conductor Gitlink, six-command Gemini
bridge and managed instruction pointers. Repeating bootstrap preserved all 11
managed files byte for byte.

Live TypeScript extraction now preserves an unchanged snapshot across later Git
commits only when its recorded source revision is a verified ancestor and its
actual contracts, source hashes, manifests, lockfile and toolchain still match.
Routing uses the same current-source evidence. Output destinations and their
ancestors are checked before creation or preservation.

Atomic completion now requires every catalogued task exactly once. Regenerating
task pages preserves progress only for unchanged full task contracts. The task
runner accepts the standard `node --import tsx` entrypoint only for its bounded
owned gate scripts. This supports the current executor without removing any gate.
Installer/bootstrap test fixtures use real temporary Git histories and isolated
fixture pins; production source pins remain unchanged.

## Initial verification and retained limits

- Python regressions: **56 passed**, including completed-track and task-contract
  state checks. See [the final log](logs/python-regressions-final.log.json).
- Independent Node source-provenance regressions: **9 passed, zero skipped**.
- Local TypeScript harness profile: **80 passed, 3 browser tests skipped, 83 total**.
  Types and formatting passed. Skipped browser tests do not count as acceptance.
- Full context regression file: **23 passed**; repaired installer fixtures:
  **5 passed**. Original failures and subsequent regression logs are retained.
- Exact pinned pnpm dependency installation completed without a lockfile change.
  Local canonical Mermaid type checking was blocked by the executor's socket
  restriction. The standard-loader attempt reached the upstream check and then
  required built package artifacts. Neither attempt is reported as a typecheck pass.
- Chromium download returned HTTP 403 locally and no usable browser binary was
  available. Actual browser and full upstream build qualification are delegated to
  the committed hosted acceptance workflow, with strict zero-skip checking.

T02-05's final atomic execution recorded **25.153 ms** for one valid parse against
the unchanged exclusive **15 ms** limit. Its semantic oracle reported no mismatch.
A separate diagnostic run completed 1,000 valid cases and 1,000 mutations with a
13.813 ms maximum, but it is not a repair and does not replace the failed receipt.
The failure and GC diagnostic trace remain in `logs/`; T02-06 stays blocked by its
failed prerequisite. No timing threshold, test population or clock was changed.

The hosted workflow targets all 30 provider-independent installed tasks, installs
real Chromium, executes the full harness without skipped cases, builds Mermaid,
typechecks its built packages and retains fresh receipts. **Its configuration is
not evidence of a hosted pass.** Hosted results and rcagent receiving verification
are recorded separately against the published commit.

No synthesis provider was invoked, no new production diagram is accepted and no
release is established by these fixture and infrastructure results.

## Review and reproduction

The panel comprises the integration owner's acceptance review, an
[evidence-integrity follow-up](review.md), and a
[safety/privacy review](safety-review.md). All four source-review findings were
addressed. Agent reviews share tools and context and are not independent human
validation. [The acceptance disposition](acceptance-review.md) records remaining
conditions. Each specialist review retains inspected source hashes.

Start with [the installation guide](../../installation.md). Initialise recursively,
install the exact locked dependencies, run the installed doctor and verify task
contracts in dependency order. The complete plan remains authoritative for
unexecuted production/provider work. Historical `validation/` reports retain their
original identities and are not relabelled as current runs.
