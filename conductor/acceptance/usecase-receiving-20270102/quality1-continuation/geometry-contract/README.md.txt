# T03-10 source-bound geometry regression contract

This is a bounded task-contract refinement for the current Usecase target. It does not claim production, browser, provider, task or protected-receiving acceptance.

The existing standalone Mermaid Conductor acceptance workflow already executes every isolated harness test with Chromium and enforces positive tests and zero failures/skips/todos. The granular task catalogue and synthesis task loop did not select either `composite-geometry.test.ts` or `winding-geometry.test.ts`, and T03-10 did not declare write ownership for the sampler and its regression sources. The additive command binds those existing checks to the task's own source-hashed receipt and the synthesis execution path. No new harness or workflow is introduced.

## Change

Only T03-10's task object changes. Its previous eleven verification commands remain byte-for-byte equal as ordered arrays, and the test-first geometry gate, dependencies, bundle manifest path, limits and acceptance thresholds are preserved. The existing two-suite command is appended after all eight actor-caption/documentation cells. The environment requires `RUN_BROWSER_TESTS=1`; the existing `requireTestsRunFor` guard rejects zero executed passes, failures, skips, pending cases or todos.

Edit ownership expands only to the existing browser sampler, composite suite and winding suite. Receipt inputs additionally bind those tests, their existing browser/quality helper modules and the harness package, lock and Vitest configuration. The existing generator rewrote only `conductor/tasks/T03-10.md`.

## Verification

The catalog regression was authored first. Against unchanged d848 catalogue bytes it ran 13 tests and failed on the missing command/source bindings (10 assertion/subtest failures). The minimal catalogue refinement then passed all 13 tests. The existing runner validates all 42 contracts; generated pages are current; the focused Prettier check passes. These bounded development checks used the available Python 3.12.16 interpreter. Python 3.14 was not present in this executor; no Python 3.14 or native GitHub acceptance is claimed.

The original 30 infrastructure task objects independently compare equal to both the qualified pin `33247f05f47633f23fcce7fa0c489fc497085911` and current source `d848878efcb2e6687c433eae39f55b9deb895224`. All other 41 current task objects remain unchanged. Neither the runner nor either workflow changed. None of the three edited files overlaps the 61 pending quality-provider request source bindings.

The native two-suite execution is still required. Historical author-side evidence records 125 passing cases (92 composite, 33 winding) in approximately 32 seconds; this refinement does not rerun or promote that historical evidence to acceptance. The unchanged per-command limit remains 240 seconds. Root owns the separate one-line winding-test ESLint repair and all subsequent publication/native receiving.
