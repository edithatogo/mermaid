# Lint repair behavior review

Date: 2026-12-31 (Australia/Brisbane). Base: `356c24b51a60ecf613c4005831618efa8d7b3bda`.
Reviewers: `overlay_acceptance`, with a separate focused read-only review of worker/orchestration behavior by `lint_async_review`.

## Finding

No blocking behavioral regression was identified in the reviewed lint delta. The changes preserve the reviewed acceptance limits, provider selection, process termination, gate ordering, and failure admission rules. One intended observable difference is richer diagnostic text for non-Error thrown values.

This review covers the other implementation agent's lint changes. It excludes the reviewer's own browser loader, browser fixture, and browser test changes from independent-review claims. It also does not independently certify the preexisting implementation, whole-repository lint, live Chromium acceptance, or provider execution.

## Behavior examined

- **Character handling:** `grammar-checks.ts` retains the non-ASCII predicate through `\P{ASCII}` with the same Unicode flag. The fixture's string-token rewrite still permits exactly UTF-16 units U+0020/U+0021, U+0023–U+005B, and U+005D–U+FFFF, with the same JSON escape alternatives and four hexadecimal digits. Reordered character classes and the unflagged `\d`/`\w` substitutions in identifiers, hashes, and model IDs retain their original ASCII sets, anchors, and quantifiers. CR/LF handling and token order remain unchanged.
- **Control-character normalization:** The other agent's change in `verify-quality-matrix.ts` removes exactly U+0000 through U+0020 before lowercasing. Iteration by code point retains supplementary characters and unpaired surrogates, matching the previous code-unit replacement. Existing strict/loose coverage and the eight look/theme cells remain present. This was source review of existing defensive checks; no new security probes were constructed or run.
- **Grammar limits:** `grammar-loader.ts` still admits 1,000–100,000 cases per family, requires a positive maximum parse time no greater than 15 ms, and admits supervisor timeouts from 1,000 through 600,000 ms. Defaults remain 1,000 cases, 15 ms, and 60,000 ms. `timedParse()` still times the awaited parse and rejects `duration >= maxMs`; the patch does not subtract scheduling/GC time or introduce retries. Both deterministic fuzz families, independent expected snapshots, round trips, and 50 sequential/25 concurrent isolation rounds remain intact.
- **Supervisor and errors:** The grammar supervisor/worker changes add braces only. The 100,000-character input bound, 2,000,000-character output bounds, `SIGKILL` timeout, report/exit-code agreement, and adapter digest remain intact. `diagnosticMessage()` preserves nullish fallbacks, strings, and normal Error text; other thrown values now use `node:util.inspect`. Failure codes and replay fields remain present. This formatting difference is not claimed to be byte-identical to the old diagnostic string.
- **Async callbacks:** `run-gates.ts` removes `async` from a callback containing synchronous report assignments. `executeGate()` now accepts `void | Promise<void>` and continues to `await work(report)` inside its existing `try`, so synchronous throws and Promise rejections still reach the blocked-report path. The separate worker/process review found no newly unhandled event-callback Promise. Process spawn/close handlers, timer cleanup, shell-disabled execution, process-group termination, and the 8 MiB output limit are unchanged.
- **Worker and orchestration scope:** The explicit JSON-argv worker remains first choice; its timeout remains 120,000 ms. The existing Gemini path still requires both configured key and model, uses the same endpoint, and retains its 120,000 ms abort. No provider fallback or credential source was added. File count/size limits, exact previous-file digests, scoped paths, and patch admission remain intact. Orchestration retains its five-attempt limit, missing-provider attempt restoration, HTTP failure stop, ordered gate completeness checks, and awaited receipt/commit sequence. Its generated grammar manifest retains the stricter 120,000 ms timeout ceiling.
- **Lint configuration:** The added harness-specific TypeScript project mapping and JavaScript fixture project expand coverage without changing rule settings. The reviewed package manifests and lockfiles have no delta from the base.

## Evidence and limits

The implementation handoff and its recorded artifacts were read and their hashes checked. Its selected run reports 80 passing tests with zero failures/skips, including all 13 grammar tests and 23 orchestration tests. Those suites include real process timeout/oversize checks, the 1,000-valid/1,000-mutation run, explicit missing-provider behavior, and rejection of incomplete gate sequences. The separate character-equivalence artifact records 131,080 string-token samples and 65,536 attribute-normalization code units. These are attributed implementation-run results, not newly executed independent tests.

This review performed source/diff inspection and SHA-256 verification only while the root coordinator ran fresh qualifications. All reviewed changed source hashes below match the handoff; `grammar-contracts.ts` is unchanged from the base. Hosted Chromium acceptance remains a separate required result.

## Reviewed source snapshot

Paths in this table are relative to `skills/mermaid-diagram-synthesizer/`.

| Source                                      | SHA-256                                                            |
| ------------------------------------------- | ------------------------------------------------------------------ |
| `scripts/lib/grammar-checks.ts`             | `436227ba519e9f28da45f8cfab52858fee23484b75a79da772bbf78ae2a930bd` |
| `scripts/lib/grammar-loader.ts`             | `1cc622aff0fb97affc4a7ba5d7b99703687db3e2e976b5149514719a212efae6` |
| `scripts/lib/grammar-supervisor.ts`         | `304d3432649b44f9de0a61779f4a5c7cf53058b8df5d582b17ea3252582992d8` |
| `scripts/lib/grammar-worker.ts`             | `76340a35b7c87a724b7fba82cd84b2cdd061a42b41065fc9b1cb9ddb25eca10e` |
| `scripts/lib/grammar-contracts.ts`          | `bea70d99eb6f5d4eaa19704fc23583120ed7bf2eef84c81e793376fb2e4ef526` |
| `scripts/lib/gate.ts`                       | `61ae32f55bf43761bc2e80476ffc993ed900bbd3ebf8764813fb65567b2f6bae` |
| `scripts/lib/process.ts`                    | `5a710643484f63a00db51ba84937dd438621cffb15e6fded9d15fd3b64f8a336` |
| `scripts/lib/run-gates.ts`                  | `e9f8d94380c4d4d0f69e6523dc252099eb3370535fd6512bef1fe5cc742adf33` |
| `scripts/lib/worker.ts`                     | `f473756fb743d8fd02a21073350f6c1346f861ca531d3d36158c627f4be21ef0` |
| `scripts/orchestrate-diagram.ts`            | `820bf68942232d8f8e1c164eb826f9c6973dbe8b8df0baf4ff7ae449f476a00d` |
| `scripts/verify-quality-matrix.ts`          | `c25ac55205f368c66a2d8d4c75a77d648708b68cc379c4bea83cc3550277248b` |
| `scripts/lib/quality-core.ts`               | `8592ad0e3371413d303e9ad0cdb23baff680b691e8abb5c6baf4e18528994408` |
| `tests/fixtures/grammar/adapter.ts`         | `07a6d1feda609e1a152cdc0831618053676c1958e148089aafc83cea96906e77` |
| `tests/fixtures/grammar/hanging-adapter.ts` | `0b5bbdb2d270ab27a2b9afd66ba3e31c248acff4f8d9e2a9844110a893518856` |
| `tests/fixtures/grammar/leaking-adapter.ts` | `09c39d505c3580d05a8450397c9c25b8c4279165c02f98bac2df1a02f6faed76` |
| `tests/grammar.test.ts`                     | `d4e7e088744d8c47429bd119bb4eeef268341bd6f1fb5d922875c57ee22d1e28` |
| `tests/orchestration.test.ts`               | `c80f440b4dee79b7d5971f5e3575d6849f84ebab8a0f41e057e2067ea7527178` |

## Evidence snapshot

These artifacts were read from `/workspace/scratch/e734fc994acf/evidence/`; the root coordinator retains the complete evidence package.

| Artifact                                  | SHA-256                                                            |
| ----------------------------------------- | ------------------------------------------------------------------ |
| `mermaid-lint-repair-summary.json`        | `dcbce1ddcc916b84c5b03a9114d3811f5857f313808a04ced5a5c735800ecdda` |
| `mermaid-lint-character-equivalence.json` | `617d268235b64c5189aa6faff027ef159041353efd88739044c8b6f7946c0918` |
| `mermaid-lint-regression-tests.json`      | `a2744b118cbd0ace37ca7ffcfae4af86f264765e960b6d7064fe16dee6d0e3ed` |
| `mermaid-lint-final-green.json`           | `37517e5f3dc66819f61f5a7bb8ace1921282415f10551d2defa5c3eb0985b570` |
