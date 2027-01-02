# Native quality attempt 2 and pending request 3: provenance review

Observed 2027-01-02T11:26:28.603847+00:00. **PASS_WITH_LIMITS for artifact/source/request provenance. Native quality and all 39 remain incomplete.**

Run 53288564193 produced the original runtime archive `9cb2752997232bfc3f3e2cdd6ed4b45b7f18382f73032cb4363b92f3da229960` (6,522,907 bytes). All 307 archived members pass CRC, safe-path, SHA-256, materialization-receipt and extracted-byte checks. The original source bundle is `e974fdab47b24366021f832c7e5673a321a24a4c6b4281812e4e5ff789e19c0f`. The retained import receipt records original Git objects; the separate adoption receipt records root's fast-forward at 11:19:17.995962 UTC. The current tracked checkout is clean at `31b7a215509199064f49803b55b1a4914423dfb8`, tree `4a060c36c2c893fd85b6b47845b7dd5254e2a5c9`.

## Actual source and response sequence

| Object                   | Exact identity                             | Meaning                                                                               |
| ------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------- |
| Previous checkpoint      | `7e7281deb54c42befae81e3c0e4cdb0dd42f7823` | Pending quality attempt2                                                              |
| External publication     | `fb6f75195bfced90d402dfc6bb8260d7cb960c42` | Changes only the request/run control binding, response envelope and retained evidence |
| Native blocked execution | `f5c7e33080e3727e118f59834f5fbef61e1a8560` | Records actual quality2 result and pending quality3                                   |
| Native source checkpoint | `31b7a215509199064f49803b55b1a4914423dfb8` | Retains the three unaccepted source files for exact resume                            |

The native accepted/received/response copies are byte-identical to external envelope `74bc60dbd5a94154f7402e4c1d872ba2685f631c8066caed9c7ac7fb8ceef7c1`. The worker's sorted JSON proposal digest is `c61af87291c4d38ce2995bb1823df953fb4cd1da6db269e1b885ca2d3891fa48`; raw proposal serialization is separately bound as `476a7570143286d73d7ffa368863eeb03dc24d14a1b7a1e2dab95349d015c2fd`. These represent different serialization layers, not conflicting receipts.

Saved external dispatch/completion records identify that session's `/root/quality_provider1`, completed at 11:00:48.580132 UTC. The native receipt records reception at 11:07:24.909550 UTC and explicitly states `diagramAccepted=false`. This reviewer verifies retained records and hashes; it does not claim direct observation of another session's dispatch. Our own `/root/quality_provider2` final `2c7a25d3…` response remains historical and unconsumed.

## Exact continuation

Request `49cadf125b2c4371bb46d8afc7f57d3b` has SHA-256 `8965c494b1266a064f63e99f31d361130bf38fa8117c6b0d1927f2061c52181c`. All 62 current-file preimages match both 31b7 Git objects and the current checkout. Relative to the previous 61-file request, only the applied geometry helper and caption-failure test change, and the external `usecasePaintGeometry.spec.ts` is added. Nothing is removed. Specification, context, instructions and grammar/browser contracts are identical. All old 61 preimages independently match 7e and fb6 before native application. The three applied files exactly match the consumed response.

The shared harness, all task-catalog objects, task pages, worker and workflows have no 7e→31b7 difference. The external control changes only `previousRunId` to 53280807623 and the exact request 2 response path. The earlier shared-harness provenance review therefore remains bound to the same source preimages; its unpublished proposal is separate from this checkpoint.

## What the native run actually established

The attempt record has ten passing gate reports and one failing quality report. Actual native tests passed **458 tests in 22 files**. Deterministic fuzzing ran 1,000 valid cases and 1,000 mutations, with maximum recorded parse time 9.015804 ms against the unchanged strict 15 ms budget. Geometry passed all 7 fixtures. The quality matrix completed all 56 unique cells in 218.535 seconds and failed with 48 `UNSUPPORTED_SVG_GEOMETRY` diagnostics on handDrawn collapsed-point paths. Twenty-eight cells have violations and all 56 retain axe incomplete entries. Completing every cell does not qualify the matrix.

The measured eager release closure shrank 877 bytes (755,325→754,448), against the unchanged strict 500-byte growth budget. Original baseline identity remains `1dae2e49f92d1349abedcad78015e37cc3da3430`; exact baseline/candidate build input digests are in the JSON report. These bounded reports do not establish absence of all findings.

Counters remain grammar 1, layout 2, quality 2. Context, grammar and layout remain completed; quality remains `awaiting_provider` with attempt 3 pending. No counter reset, gate relaxation, completed-phase reopening or all 39 acceptance occurred. The next permissible step is independent review of the fresh request 3 provider reconciliation, preserving the external geometry test, followed by root's exclusive ordinary continuation.

The sibling JSON contains all checks, exact archive/receipt/commit bindings,62 preimages and frozen evidence paths. This audit did not invoke tests, browser, provider or controller, and did not mutate source, Git, remote, workflow or Library state.
