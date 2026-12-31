# Actual hosted acceptance at c5437a2

Source commit: `c5437a2f5f0f4b075f5b4d91d2c4ed223e590021`.
[Installed acceptance run](https://github.com/edithatogo/mermaid/actions/runs/52972844172)
finished with **failure**; [full lint](https://github.com/edithatogo/mermaid/actions/runs/52972844151)
finished successfully. These records retain those conclusions.

| Gate                                                 | Observed result                                                                      |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Python / independent Node regressions                | 56 / 9 passed                                                                        |
| Full harness with real Chromium                      | 88 passed; zero failed, pending or todo                                              |
| Canonical Mermaid build and built-package type check | Passed                                                                               |
| Full lint, config synchronization, cycles, docs      | Passed                                                                               |
| Atomic task sequence                                 | 27 current passes of 30 required                                                     |
| T02-05 and T02-06                                    | Both passed on this hosted runner                                                    |
| T03-06                                               | Receipt admission failed despite both commands exiting zero with eight passing tests |
| T03-07 and T03-08                                    | Blocked by their prerequisite chain                                                  |

The [harness report](runner-evidence/harness-tests.json),
[task outcome summary](runner-evidence/acceptance.json), and
[actual T03-06 receipt](workspace-evidence/conductor/.runtime/task-receipts/T03-06.json)
provide the detailed observations. Colour sequences in the captured test summary
prevented the old positive-count regex from recognizing its result. This is a
receipt-reader defect; the original failed run is not changed into a pass.

[artifact-origin.json](artifact-origin.json) maps every original ZIP member to
its retained path and SHA-256. Artifact ID **18333706146** was downloaded as ZIP
SHA-256 `ca52ca02b80417ca0cf3dd46f11e9d7d4094d3c68a0d76bf561d4d08ea3fbd59`.
Source JSON files retain their exact bytes. Raw `.log` files are stored in JSON
envelopes that preserve their original text and hash. The original archive roots
are mapped to `runner-evidence/` and `workspace-evidence/`.

[workflow-jobs.json](workflow-jobs.json) retains observed GitHub job/step states.
The local grammar timing failures remain in the earlier checkpoints. This run
qualifies recorded infrastructure and synthetic fixtures only; no provider ran
and no production diagram or release is accepted.
