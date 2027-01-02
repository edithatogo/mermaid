# Current qualified Usecase checkpoint

Native run `53319876297` verified all 39 installed tasks at source `c10f6514762ce7debdadac62f5f8052945245b85`
(tree `ddf224648d250c72da1c66a7a07ab701ac88d88e`) and passed independent archive admission.
T02-09–12, T03-09–10 and T04-07–09 are complete against that exact checkpoint.
The original 30 infrastructure tasks and all earlier successes and failures remain preserved.

Actual provider phase acceptance remains bound to run `53306564930` and the unchanged
Usecase archive. This fresh run is a completed-checkpoint replay; it did not call a provider.
Track 04 remains in progress for portable-overlay tasks T04-10–12.

Qualified native checkpoint only; this later record commit, protected Mermaid receiving and the rcagent gitlink require separate current checks.

[Source-bound acceptance evidence](../conductor/acceptance/usecase-receiving-20270102/canonical-closeout-20270103/README.md) · [Native run](https://github.com/edithatogo/mermaid/actions/runs/53319876297)

## Historical infrastructure report

The original report follows without changing its recorded results or qualifications.

# Implementation and validation report

## Result

The requested repository overlay, Conductor foundations, four tracks, repository skill and executable verification/orchestration scripts are implemented. The local regression suite reports **71 passed, zero failed and three explicitly skipped browser integration tests**. TypeScript checking and the harness formatting check pass. Bootstrap installation and rerun also succeed against the actual pinned Mermaid checkout.

This is infrastructure evidence. No new Mermaid diagram has been admitted, and no paid synthesis API was called. Actual Chromium geometry, the eight-cell visual/accessibility/security matrix and a complete provider-driven Mermaid generation remain unqualified in this environment. The production gates retain those requirements and return blocked or failed results when evidence is unavailable.

## Source and runtime

| Item | Recorded value |
| --- | --- |
| Mermaid source | `7a027f757cbecf87d93cb7da591506b66f6f134d` |
| Mermaid package | `12.3.0` |
| Conductor source | `6e8f9a860bcdd6a2c423473c12e745200688c633` |
| Mermaid lockfile SHA-256 | `491bd71f2f09902927380c6c51b1ef0dcf31b4751a96129b039f7612c424c599` |
| Node used | `v24.22.3`, Linux x64 |
| Harness dependencies | Exact direct versions and transitive integrity data in the private package manifest/lockfile |
| Versioned delivery | See [delivery.json](./delivery.json) for the code commit and recorded acceptance boundary |

Live extraction found 17 contracts and 230 inferred theme properties. The property list comes from the live JavaScript theme implementation; it is not presented as an upstream named interface.

## Executed checks

| Area | Result | Evidence |
| --- | --- | --- |
| Context, bootstrap and AST lint | 15 tests passed | `test-results.json`, `context-engine.json` |
| Grammar/fuzz/state harness | 13 tests passed | `test-results.json`; three standalone gate reports |
| Geometry, contrast and bundle calculations | 16 tests passed | Geometry tests plus non-browser quality tests in `test-results.json` |
| Orchestration and worker protocol | 23 tests passed | `test-results.json` |
| Overlay installation | 4 tests passed | `test-results.json` |
| Live browser profile | 3 tests explicitly skipped in aggregate suite | `test-results.json`; actual failed launch in `browser-execution.json` |
| TypeScript | Passed for the private harness and root gate-runner entry point in the installed Mermaid checkout | Executed `tsc --noEmit` commands |
| Formatting | Passed using the target repository's Prettier settings | Executed `npm run format:check` |
| Bash and Python | Bootstrap syntax and all three Python helper compilations passed | Executed syntax/compile commands |
| Actual Mermaid bootstrap | Installed successfully and reran successfully at the pinned source revision | `upstream-installation.json` |
| Actual Mermaid context extraction and routing | Passed; implicit release-grid request routed to `SequentialGrid` / `timeline` | `upstream-context-extract.json`, `upstream-context-route.json` |
| Independent repository-skill trial | Replayed original routing and structured-error probes with required outcomes after fixes | `skill-trial-replay.json` |

The aggregate suite has 74 tests in six files. Three browser tests remain visible as skipped rather than being removed or reported as passing. Every production browser gate still attempts a real browser run.

## Standalone parser evidence

The complete synthetic Chevrotain fixture used seed `20261118` and the final recorded adapter SHA-256 `e66d6d5ddddaefa71535517063a3584b77fe18ed379363f72ddcd5f932c77fbd`.

| Measurement | Observed result |
| --- | --- |
| Token vocabulary / grammar rules | 10 / 2 |
| Mandatory input features | All seven: Unicode, emoji, escaped quotes, CRLF, comments, `accTitle`, `accDescr` |
| Valid generated cases | 1,000 |
| Single-token mutations | 1,000 |
| Accepted / rejected mutations | 139 / 861 |
| Timed parse invocations | 3,153 |
| Maximum parse duration in final recorded run | 0.401117 ms |
| Configured exclusive parse limit | 15 ms |
| Sequential isolation parses | 100 |
| Concurrent/interleaved isolation parses | 50 |

The maximum is a measurement of this fixture and runtime, not a bound for arbitrary generated grammars or hardware. Promise.all schedules calls in one V8 isolate; it does not demonstrate multicore execution. The test compares independent instances and retained snapshots, including metadata and `clear()` behavior.

Standalone reports:

- [Grammar definitions and syntax cases](./grammar-definition.json)
- [Seeded property tests and timings](./grammar-fuzz.json)
- [Database state isolation](./grammar-isolation.json)

## Independent review corrections

Review and forward execution found and corrected substantive problems before delivery:

- Missing browser or quality reports can no longer qualify a phase. Admission requires the exact complete ordered sequence and matching report/exit status.
- Message-only `line N, column M` errors no longer satisfy the structured error contract. A deliberately noncompliant adapter now fails with `UNSTRUCTURED_PARSE_ERROR`.
- Module-level accessibility state, token shadowing, grammar ambiguity, unlocated errors and independent semantic mismatches are rejected by dedicated fixtures.
- Resume permits only recorded failed-stage changes with matching hashes and rejects unrelated edits. Previously changed wiring files remain part of the eventual verified commit.
- Automatic commits reject unrelated staged files. Commit receipts are persisted separately to avoid self-reference.
- Shared TypeScript/YAML wiring edits preserve existing registrations, schemas and default-generation logic. The optional `.build/jsonSchema.ts` key insertion is narrowly constrained.
- Bundle reports validate actual emitted bytes and hashes, static transitive imports, dynamic implementation reachability and the exact 500-byte rejection boundary. A source-input digest binds dirty candidate bytes to the report.
- Visible filled shape ownership is checked. Unsupported shapes/effects fail explicitly. Sampled curves carry conservative screen-space error bounds; ambiguous near-threshold geometry cannot silently pass.
- The installer rejects conflicting files, tampered source bytes, and linked destinations before copying. Bootstrap accommodates Mermaid's `.agents/` ignore rule only for the explicitly requested submodule/gitlink.

Orchestration's full lifecycle tests use controlled gate outcomes to exercise state, archive, receipt and retry logic. They are labelled as state-machine tests; they do not substitute for a live generated-diagram admission run. A separate orchestration test invokes the real grammar CLI and fixture through the real loader.

## Browser restriction

The live geometry CLI was actually attempted using `/usr/bin/chromium`. It exited with code 2 and `status: blocked` before creating a page. Chromium reported a prohibited process-singleton socket operation; the runtime also rejected ptrace. The initial bundled browser download did not yield a usable archive, and the installed system binary could not run under these process restrictions.

The evidence is [browser-execution.json](./browser-execution.json). There is no claimed browser screenshot, geometry pass, eight-cell matrix pass, axe pass or XSS-rendering pass from this session. The corrective action is execution on a development or CI runner that permits Chromium; the gate itself is not weakened.

## Qualification still required for a generated diagram

1. Configure an authorized synthesis backend and the target Mermaid dependency environment.
2. Run the orchestrator for a concrete new diagram specification in a clean owned worktree.
3. Verify the adapter imports the production parser/DB and pass semantic, timing, error-location and isolation gates.
4. Run repository type checking, diagram tests, configuration generation and actual baseline/candidate Mermaid builds.
5. Run Chromium geometry, every look/theme cell, contrast, accessibility, adversarial cases and the measured lazy-bundle gate.
6. Confirm completed phase receipts, updated capability metadata and the archived track.

No claim is made that finite fuzzing proves arbitrary-language correctness, that sampled SVG geometry establishes universal collision freedom, or that the adversarial corpus establishes complete XSS immunity. The code exposes concrete acceptance evidence and clear unsupported cases.

## Commands reproduced during delivery

```bash
npm ci --prefix skills/mermaid-diagram-synthesizer --ignore-scripts --no-audit --no-fund
npm run typecheck --prefix skills/mermaid-diagram-synthesizer
npm test --prefix skills/mermaid-diagram-synthesizer -- --reporter=json --outputFile=../../validation/test-results.json
npm run format:check --prefix skills/mermaid-diagram-synthesizer
bash -n scripts/bootstrap-conductor.sh
python3 -m py_compile scripts/apply-overlay.py scripts/build-gemini-bridge.py scripts/package-deliverable.py
```

On this hosted runtime, direct `tsx` CLI IPC was unavailable. The supported Node loader successfully ran TypeScript gates:

```bash
node --import ./skills/mermaid-diagram-synthesizer/node_modules/tsx/dist/loader.mjs \
  skills/mermaid-diagram-synthesizer/scripts/fuzz-grammar.ts \
  --root . \
  --manifest skills/mermaid-diagram-synthesizer/tests/fixtures/grammar/manifest.json \
  --report validation/grammar-fuzz.json
```

This invokes the same gate and preserves the timeout, error and threshold rules.
