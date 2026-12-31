# Repair qualification checkpoint

This checkpoint follows the browser-loader and typed-lint failures at workspace
commit `356c24b51a60ecf613c4005831618efa8d7b3bda`. It records the repaired working
source through file hashes and actual process results. Hosted qualification of
the eventual published repair commit remains separate.

## Atomic results

**25 current passes, one failed task and one blocked dependent task** were recorded
in one fresh 27-task sequence. There were no retries of the unchanged timing gate.
The [summary](summary.json), [outcomes](task-requalification-results.json),
[full 42-task freshness view](task-requalification-status.json), and
[individual receipts](task-receipts/) retain the exact scope.

| Track                    | Current passing contracts |
| ------------------------ | ------------------------- |
| Context and installation | T01-01–08                 |
| Grammar harness          | T02-01–04, T02-07–08      |
| Geometry and quality     | T03-01–05                 |
| Orchestration            | T04-01–06                 |

T02-05 failed its unchanged strict `<15 ms` parse limit: the observed maximum was
**18.733512 ms**, displayed as **18.734 ms**. Seed `20261118`, failure path `771`,
and the generated counterexample are preserved in the
[actual fuzz report](grammar-fuzz-report.json). This run completed 771 valid cases;
it did not complete the required 1,000-case family or execute its mutation family.
T02-06 was blocked before executing because T02-05 lacked an accepted receipt.
No threshold, clock, case count or acceptance expectation was relaxed.

The read-only receipt audit matched all 27 task records and their current input,
read and output hashes. The task runner's existing admission routine returned
exactly the 25 passes shown in the retained full-status JSON. Task receipts bind
file bytes and dependency receipts; they are not portable proof for a new clone.
The installed doctor and source-contract provenance checks also passed.

## Repair checks

- All **56 Python regressions** passed. The full repository Prettier scan passed.
- The native-browser-import loader's **five VM regressions failed before the fix
  and passed afterward**. They exercise real native ESM modules in another VM
  realm; they do not constitute live Chromium acceptance.
- The selected six-file harness run passed **80 tests with zero failures or
  skips**. A separate loader/quality run passed ten cases and skipped the three
  live-browser cases. These overlapping runs must not be added together.
- All introduced TypeScript sources passed scoped ESLint. Harness types, the
  additional lint project, and formatting passed. Nine independent Node
  provenance regressions passed. Earlier monolithic local lint attempts exhausted
  resources; full lint on the final project mapping remains a hosted gate.
- Character-equivalence checks retained the grammar and normalization behavior;
  the implementation handoff and both red and green lint reports are archived
  under [evidence](evidence/). The [behavior review](../lint-behavior-review.md)
  records the inspected error, timeout, provider and gate boundaries.
- The actual Mermaid release build passed with the standard Node loader.
  Configuration generation, direct declaration checks for all seven packages,
  and the built-tarball TypeScript check passed. See
  [the direct package results](mermaid-direct-type-results.json),
  [the release build log](../logs/mermaid-release-build-node-loader.log.json), and
  [the built-tarball check log](../logs/mermaid-built-types-node-loader.log.json).

Logs in [logs](logs/) are JSON envelopes containing exact original process text
and its original SHA-256. Source JSON reports and receipts retain their bytes;
only authored Markdown was formatted. The original local checkpoint and failed
hosted attempts remain intact in the parent acceptance directory.

## Remaining scope

The installed workflow must still execute live Chromium, full lint, build/types,
and all 30 provider-independent atomic checks on the published repair commit.
Three browser tasks are unexecuted locally. Six production-diagram tasks and three
provider/end-to-end tasks remain open. The last three catalogue tasks apply only
to the portable overlay, not this installed workspace. No provider was invoked,
no clinical diagram was invented, and no production diagram or release is accepted
by these infrastructure and synthetic-fixture results.
