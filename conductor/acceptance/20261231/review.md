# Mermaid Conductor follow-up review — 31 December 2026

## Verdict and scope

The four findings from the initial review are addressed in the source identified
below. No blocking finding remains within this follow-up's bounded scope.
This is an engineering source review by the `rcagent_audit` agent, using shared
conversation context and separate file inspection. It is not independent human
review, final receiving verification or production-diagram acceptance.

The reviewer read the implementations and discriminating regression assertions.
The reviewer did not rerun the test suites or edit implementation, registry or
metadata. This document is the only file written by this follow-up. Later source
changes require comparison with the recorded file identities.

## Findings retained and dispositions

| ID                   | Initial finding                                                                                                                                                   | Follow-up disposition and evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1 — high            | Committing context snapshots advanced HEAD, causing identical source to rewrite `sourceRevision`, invalidate owned-output checks and dirty a reproduced checkout. | Addressed. `verifyContext` admits the fresh artifact, compares all substantive fields, and retains earlier provenance only after `validateContractSnapshot` confirms ancestry and current source/manifest/lockfile hashes. Reports distinguish `sourceRevision` from `checkoutRevision`. The real-Git regression commits snapshots and unrelated documentation, requires byte-stable extraction and routing, then verifies refresh on a real source change and rejection/replacement of null or unrelated provenance. |
| R2 — medium          | Plan generation retained an accepted marker solely by task ID when the task's contract changed.                                                                   | Addressed. Every generated task page includes a digest of the full JSON task contract. Progress is retained only while the prior page equals the newly generated page; changed or absent contracts reset the marker. The regression retains unchanged accepted/in-progress tasks, adds a task, then changes an accepted task's verification command and requires its marker to reset.                                                                                                                                 |
| R3 — structural      | The doctor's completed-plan check ignored tasks omitted from the plan because it did not compare with the catalogue.                                              | Addressed. Completion requires the exact nonempty catalogue ID set, matching item count, valid recognised markers and all items completed. Missing and duplicate task regressions supplement the blocked-marker regression. The source also rejects malformed checkbox lines within the managed block.                                                                                                                                                                                                                |
| R4 — output boundary | Existing-output containment did not cover first creation below linked ancestors, and unchanged linked output could be preserved as a passing artifact.            | Addressed for the reviewed extraction, routing and gate-report paths. `safeOutputWithinRoot` uses lexical containment plus `lstat` checks on existing destination components, rejecting linked files/ancestors and incompatible entry types. Extraction and routing check before work and again before output handling. Gate-report write failures become blocked results. Regressions cover linked snapshot files, linked destination ancestors with absent output, and preservation of a linked report's target.    |

Implementation evidence:

- [Extractor](../../../skills/mermaid-diagram-synthesizer/scripts/extract-ast-contracts.ts),
  [router](../../../skills/mermaid-diagram-synthesizer/scripts/route-exemplar.ts),
  [output/gate helper](../../../skills/mermaid-diagram-synthesizer/scripts/lib/gate.ts),
  and [source provenance validator](../../../skills/mermaid-diagram-synthesizer/scripts/lib/contract-integrity.ts).
- [Task-page generator](../../../scripts/generate-task-pages.py) and
  [installed doctor](../../../scripts/conductor-doctor.py).
- [Context regressions](../../../skills/mermaid-diagram-synthesizer/tests/context.test.ts),
  [task-page regressions](../../../tests/test_task_pages.py), and
  [setup/completion regressions](../../../tests/test_conductor_setup.py).

The authentic Mermaid/Conductor installation checks remain distinct from the
explicitly temporary Git fixtures. Production pins were not changed by these
repairs. The browser catalogue change still runs the complete quality test file
with `RUN_BROWSER_TESTS=1` and retains the executed-test/no-skip requirement.

## Execution evidence inspected, not independently rerun

The integration owner's retained logs report 23 passing context cases and a
TypeScript check without compiler diagnostics. Its Python regression log reports
56 passing cases. These are observed root-run records, not new executions by
this reviewer; their identities are listed below for receiving reconciliation.

At this review checkpoint, `local-task-results-final.json` records passes for
T01-01 through T01-08 and T02-01 through T02-04. T02-05 records a failed test-first
command, with no verification commands run. Investigation of that failure and
later task execution remain with the integration owner. No completion of all
42 tasks, the whole grammar track, production synthesis, full browser matrix,
upstream receiving or rcagent's final submodule pin is asserted by this review.

The execution files were inspected in the integration workspace under the
relative paths below. Their later durable placement and the final nested
checkout's verification belong to the integration receipt.

| Root-run evidence path                             | SHA-256 at review                                                  |
| -------------------------------------------------- | ------------------------------------------------------------------ |
| `acceptance-logs/context-provenance-red.log`       | `8f51dadc832634c332402f507a76aa9e95d640c92d7d979e69bc4d99f33b231e` |
| `acceptance-logs/context-provenance-green.log`     | `da206293057841eb8d7879f482d952f307c35701b5d64e7a909b4f3b2d435041` |
| `acceptance-logs/context-provenance-typecheck.log` | `16f50a6eff5a4c69cb4eb93e58339e33a558425abb9ed4f41128f91f74b0e618` |
| `evidence/python-regressions.log`                  | `feeb6346de4da124b67d715282ead4c4af395c798665d2498ca74067af96ef43` |
| `evidence/local-task-results-final.json`           | `42c202ccf20ca572702903ad7553fc074a07da5253b218be914492cce6e12338` |

The initial failing context-provenance log is retained alongside its corrected
run; this review does not replace the original negative result with the pass.
A historical result is not promoted to evidence for a later changed source.

## Reviewed source identities

These hashes identify the exact working-tree source reviewed, independently of
the later installation commit or rcagent Gitlink.

| File                                                                   | SHA-256                                                            |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `scripts/generate-task-pages.py`                                       | `712399fa52e1057e55bc6991b0ba18773f41396d327ae032003ffa51732fba15` |
| `scripts/conductor-doctor.py`                                          | `035293cbd62c32b1e01a27299f9734f9f945d1abd18efae32dc91cca9d68d124` |
| `tests/test_task_pages.py`                                             | `f08cb870a539c89c2ac91c881f4e95a71d80607a6769791d0301aed39aecf6e2` |
| `tests/test_conductor_setup.py`                                        | `18b96b0695d1392dcdff4831b1e11835d113bc4c1afbeddcc6af042ee1b15d7e` |
| `skills/mermaid-diagram-synthesizer/scripts/extract-ast-contracts.ts`  | `414ea06d62b3e90f04fd2cc8ec8bcff7d7778bbbc3b6e0dfb9adf4a72aa5e185` |
| `skills/mermaid-diagram-synthesizer/scripts/route-exemplar.ts`         | `28a76a5dc512e41b501e4de5590d0c3074f8b8047dfcac86aa0834bdb78eee64` |
| `skills/mermaid-diagram-synthesizer/scripts/lib/gate.ts`               | `7486ee938a20136048bf67633ae26ae6695bdbad949860a5978a21ec674cb951` |
| `skills/mermaid-diagram-synthesizer/scripts/lib/contract-integrity.ts` | `2d74679ff08d263538cb52b6becb372f91d82ddcdc432e7b057aa054879733fb` |
| `skills/mermaid-diagram-synthesizer/tests/context.test.ts`             | `9fb5164ee6e26b52474a94c8e8d6f1fc7bd3290cf52e29beb20ce886898a84cd` |
