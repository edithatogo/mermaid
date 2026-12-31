# Track 01 acceptance and implementation record

The Conductor context-engine overlay was revised on **19 November 2026 (Australia/Brisbane)**. This is a current local source change against the portable overlay, not a modification of `mermaid-js/mermaid`. The pinned Mermaid source is `7a027f757cbecf87d93cb7da591506b66f6f134d` and the Conductor source is `6e8f9a860bcdd6a2c423473c12e745200688c633`.

## Changes made

1. `scripts/mermaid_source.py` verifies real Git worktree root, pinned Mermaid commit presence and ancestry, canonical package identity, pinned Git tree entrypoints and current worktree files. Synthetic lookalikes cannot pass this check. The test fixture can inject its own pinned commit into the internal function, but neither installer nor CLI allows a production pin override.
2. `scripts/apply-overlay.py` rejects invalid checkout targets before copying *any* overlay file or modifying `.gitignore`. Its isolated file-copy test uses an explicitly mocked source preflight, while the separate CLI test exercises the real fail-closed preflight.
3. `scripts/bootstrap-conductor.sh` no longer uses `git init` for invalid directories, and runs installed Conductor doctor before announcing readiness or linking Gemini globally.
4. `scripts/conductor-doctor.py --mode installed` checks Mermaid commit ancestry and requires a clean pinned Conductor submodule, not merely correct HEAD and `.gitmodules`/gitlink pointers.
5. Task descriptions, source binding, Track 01 metadata and documentation were updated without promoting incomplete tasks.

## Actual executed checks

The Python regressions were run in two groups because one aggregate run exceeded the command execution window. `test_conductor_tasks.py`: **23 passed / 0 failed / 0 skipped**. The other eight Python test modules: **36 passed / 0 failed / 0 skipped**. Combined **59 independently executed tests**, no failures. The exact task verifier accepted **T01-01, T01-02 and T01-03** with source-bound receipts; it blocked T01-04 through T01-08. Source/installer tests include an initial failing RED case for a pseudo checkout that the old bootstrap converted into a Git repository.

The standalone Markdown source-book packager was also hardened: it now verifies the canonical SHA-256 manifest without reordering or rewriting it. Both source-book preservation and stale-manifest rejection regressions passed, and its overlay-only tests are excluded from installed Mermaid checkouts.

The CI workflow and source manifest are reproducible but the hosted runner has not been executed. Node's production harness packages are not installed, and a writable pinned Mermaid checkout is unavailable here. No TypeScript, Chevrotain, live diagram or browser gate is claimed passed in this continuation.

## Remaining work, in strict sequence

First provide a writable, real Mermaid checkout containing the pinned commit. The installer and bootstrap will refuse unrelated checkout ancestry. Install the overlay using `python3 scripts/apply-overlay.py --target mermaid --bootstrap`, then run `python3 scripts/conductor-doctor.py --mode installed` from `mermaid`. This qualifies **T01-04** only when the actual pinned submodule, matching origin, six Gemini bridge commands and clean working tree are present.

Then install the exact pinned Mermaid and harness dependencies and execute `python3 scripts/conductor-task.py --verify T01-05`, `--verify T01-06`, `--verify T01-07`, and `--verify T01-08` from the Mermaid root, retaining the report JSON and full logs. In particular, T01-05 must regenerate source-grounded declarations and hashes; T01-06 must route all four topologies; T01-07 must run the real AST lint regression; and T01-08 must check context freshness and grammar-stage air-gapping. A Python fixture, unsupported test skip or historical receipt does not substitute.

**Track 01 remains in progress.** The JSON alongside this report preserves the exact local task verdicts and blockers.
