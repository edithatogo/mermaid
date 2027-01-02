# Independent receiving review — bounded geometry repair

## Decision

**Signed off for bounded source/evidence receiving. No blocking finding.** All **14 independent assurance checks pass**.

The implementation under review is the three-file `geometry-code.patch` applied over native checkpoint `b3805960b3fd2f26939a76a436a5f9f331cc1dd8`. This is approval of those source bytes and their development evidence, not provider-phase, production-diagram, full visual/security/accessibility/performance, CI or all-39-task acceptance.

| Delivered source              | SHA-256                                                            |
| ----------------------------- | ------------------------------------------------------------------ |
| browser-sampling.ts           | `ec8a412f6f05f8c5de01e4aa6a21fc191bb361cc8a5c1d408ec786579f463d77` |
| composite-geometry.test.ts    | `9dfda1d39325af48ec48f6612ed2d07f8fd685434958a2ff2a279260909ddbf5` |
| winding-geometry.test.ts      | `4657b492fb2f0e4da1c6afb37e355d8452b0be54f7787427b1176cfa4df8ed0e` |
| geometry-code.patch           | `2ca28b48c1e2269675449dbffe6c3efc0d55d4f746080f5f3ba215fade8aaca2` |
| Final 69-file source manifest | `6c535319225516720de04cd0ecc1e338123fefc5e3832ce479544549afd27a9c` |

All three receiving files match their delivered and frozen source, and their immutable-checkpoint preimages match the patch guards. All **583 indexed evidence files** and all **69 frozen source files** independently rehash correctly.

## Correctness and preservation

The point-collapse paths now add explicit unsupported diagnostics both when adaptive computed contours collapse below two points and when reconstructed native geometry has zero length. The unchanged audit converts those diagnostics to `UNSUPPORTED_SVG_GEOMETRY`; an unrelated retained shape cannot hide the omitted native paint and produce acceptance.

Zero computed stroke width produces no stroke part while preserving actual fill. Positive subpixel strokes remain measured. Unresolved widths retain an unsupported diagnostic and no longer fabricate a one-pixel stroke. A proven unfilled/unstroked zero-length line can be ignored beside actual fill.

The existing composite-marker rejection now runs **before** the no-fill/no-stroke return. Native marker paint therefore cannot evade the gate just because the carrier has zero stroke width. Its browser witness compares actual SVG screenshots with and without the marker reference. The test restores scrolling in `finally`, preserving existing coordinate assertions.

All original composite and winding test lines remain unchanged and in order; changes only insert new cases. The original **109 cases**, including the prior zero-area witnesses, are preserved, with **16 added cases**. The prior classifier, geometry core, contracts, related browser code and pinned dependencies match the reviewed source. Endpoint tolerance **2px**, approximation envelope **0.1px**, fill-region capacity **4096**, fill-rule/opacity policies and existing bounded capacity checks remain intact. No dependency was added.

## Actual native evidence

The final recorded run executes the real Chromium suite with `RUN_BROWSER_TESTS=1`: **125 passed, 0 failed, 0 skipped/todo**, exit0. Every individual assertion result is passed, source remained unchanged, and the log/report bind to the final manifest. Runtime records identify Node24.24.0 and Chromium159.0.8154.6. Final typechecking and formatting receipts also bind to that same source manifest.

Native suite log SHA-256:

`27699b89540dc2425bacac2f6c4d732f9f5e7402c30390b651a8a8e1ffe9d3b8`.

The retained probe has **8 rows: four unique cases executed twice against the same combined implementation**. It is not evidence for eight unique cases or two different implementations. Ordinary fill and zero-width-with-fill pass; real fill and round stroke lost through computed serialization are explicitly rejected. All eight rows report no silent omission, and there are no browser errors. The sampled modules match the delivered implementation, and the original probe body differs only in its evidence-directory literal.

Probe log SHA-256:

`fbe30e3979199964e57a78c1f13f128bef5e7fec547a503055e6fffcbb9660a6`.

Earlier failures are preserved: the initial targeted RED results, additional width/no-paint/marker RED controls, the 124/125 first complete attempt, and formatting correction. Two exit75 lock timeouts are retained as **unexecuted attempts**, not tests or passes. The author's prior Role2 work does not provide independent approval; this receiving review is separate from those author executions.

## Prior manifest-binding source-age finding: resolved

The integrated Python receipt records **172 passing tests** and includes all **five captured-manifest cases**. Its eight listed source hashes are stable before/after execution and match the current integrated files, including the helper, catalogue, controller, workflow, generated task page and delivered sampler.

The raw log matches SHA-256:

`a0df878fc962dabb4cc49bbe97fdd7c2b904095216b17a8755b1907b5b34cf8c`.

This resolves the earlier comment that the five-case GREEN predated the integrated source hashes. The older GREEN remains retained; no history was rewritten.

## Request2 and documentation boundary

The pending request remains SHA-256 `5e42a027a1197dc353ce327ad2b03019b128af797af80b80398b7fe634d1c9f7`. Its embedded Conductor renderer guide remains `f05c687bfd5244c6d579b72d68a04fce93e85e4881fb5f8b02d8acf447769f1c`.

The separate `geometry-docs.patch` includes a change to that embedded guide. Do not apply the entire documentation patch while preserving request2. Separate skill reference updates do not enter the request context; the embedded guide change must remain deferred until a legitimate later phase/request. The author snapshot includes deferred documentation, but this receiving sign-off covers only the applied three-file code patch.

## Review scope and artifacts

This reviewer inspected source, validated patch/preimage relationships, rehashed evidence and checked recorded results. No native test, browser, controller, provider, CI trigger or source/ref mutation was performed.

- `audit.json`: all 14 checks, exact source/evidence hashes and finding closure.
- `audit.py`: reproducible read-only consistency checks.
- `audit-attempt1.py` and `audit-attempt1-error.json`: initial review-instrument argument-name collision retained; corrected without source changes.
- `REVIEW.md`: this signed-off scope.

Exact-commit hosted qualification and real production acceptance remain the integration owner's next gates.
