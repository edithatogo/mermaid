# Independent review — installed capture binding preparation

## Verdict

**No blocking implementation finding in the bounded preparation repair.** It fixes the observed installed T03-10 precondition without bypassing the existing gate or changing the controller's manifest rules. Native production acceptance remains pending.

Snapshot evidence and current source hashes are in `review.json`. Observed native checkpoint: `b3805960b3fd2f26939a76a436a5f9f331cc1dd8`.

## Gate preservation

The helper checks the selected diagram/runtime identity, requires both capture snapshots, confines the candidate entry to the exact normalized candidate directory and requires that entry to exist inside the repository. It then reuses the existing `manifestFor(..., true)` body. That body is byte-identical apart from export visibility; its grammar checks, fixtures and security inputs, fixed bundle budget and module/snapshot bindings are unchanged.

The helper reports **prepared**, with `diagramAccepted:false`. It intentionally does not certify capture hashes or freshness. The unchanged `task_paths` and capture validators still require the actual source/input/output bindings before task execution. No freshness rejection or threshold check has been removed.

The installed workflow invokes preparation after real baseline/candidate capture and before source-context preparation and immutable task receipts. Its existing pipeline failure propagation remains in effect. T03-10 only gains inputs for the helper, controller and regression test; original commands, dependencies, limits and eight caption cells remain unchanged. The other 41 task objects are unchanged.

## Test evidence scope

The retained RED demonstrates the absent workflow preparation step. The retained GREEN records five passing cases, including preservation/idempotence, missing captures, outside candidate entry, weakened grammar, and workflow ordering/input binding. Both raw logs match their recorded hashes, and the test source is identical between RED and GREEN. I did not execute tests.

During review, the catalogue, helper and controller acquired newer byte hashes than that GREEN receipt, including integration of the previously reviewed duplicate-trackId fix. The existing GREEN remains valid historical evidence for its own source. **Include the five cases in the final integrated validation and bind its exact source hashes.** No additional standalone test run was started by this reviewer.

## Pending request 2 and documentation changes

Request `22fe1e36cb5e47778eb21e5f4598b17c` has verified SHA-256:

`5e42a027a1197dc353ce327ad2b03019b128af797af80b80398b7fe634d1c9f7`.

All 49 current source preimages still match at this snapshot. The request includes the actual text and hash of **`conductor/code_styleguides/d3-rough-renderer.md`**, SHA-256 `f05c687bfd5244c6d579b72d68a04fce93e85e4881fb5f8b02d8acf447769f1c`. That file remains exact.

`route-exemplar.ts` explicitly builds layout context from selected AST contracts, that Conductor guide and selected exemplar files. `stageInstructions` remains unchanged. It does **not** load the separate extension renderer guide or `skills/mermaid-diagram-synthesizer/references/adapter-contract.md` into this request.

Therefore:

- Editing only the separate skill renderer/reference documentation does **not** change this pending request's reconstructed bytes.
- Editing the embedded Conductor renderer guide, request contracts, selected source/exemplar files or stage instructions before consumption can invalidate request 2. Keep the embedded guide unchanged until a legitimate later phase/request.
- Reference documentation edits can still invalidate task receipts that bind those files; exact-source receiving checks remain necessary.
- Invoking the new preparation helper against the **actual pending synthesis checkout** would change `validation/manifest.json`, one of the 49 preimages. Keep preparation in the separate installed-acceptance checkout as wired. Fixture-based unit tests do not mutate the pending production source.

No provider, controller, browser, native gate or product test was invoked by this reviewer; no repository source/ref was changed.
