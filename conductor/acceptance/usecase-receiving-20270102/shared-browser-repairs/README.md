# Shared browser repairs — 2 January 2027

This is a reviewed implementation checkpoint for native qualification. **Usecase
production acceptance, all 39 installed tasks and protected receiving remain
pending.** The pending quality-attempt-4 response is not part of this commit.

## Continuity and scope

The predecessor is `3bb0aed401635ac7e41e722aee96143624e52cb2`, tree
`d3f331581b724365e24ffbc1edeefbabf2b0c022`. The fourteen shared source files are
bound in [source-index.json](./source-index.json). The
[integration receipt](./integration.json) verifies that all 62 files in pending
request `dd71dc2f2e324ffdbdb2fec126ca624f` remain unchanged. Its SHA-256 is
`7124f35df90c2907f2f6480d9f94fb51cfe7a4c1984810dd677b9add1404a466`.

The [independent request audit](./reviews/pending-provider-request.json) checks
context, styleguides, ancestry and the original installed pin. All 30 original
infrastructure task objects remain unchanged against
`33247f05f47633f23fcce7fa0c489fc497085911`. Only T03-10 changes; the other 41 task
objects are unchanged. Its first eleven of twelve native commands, dependencies
and test-first command are preserved. The final existing command additionally
runs the seed, metadata/retention and existing marker suites, with positive
execution and zero skips mandatory.

Quality has consumed three of its five attempts. Attempt four remains pending.
This checkpoint leaves synthesis control and provider responses unchanged. Its
future continuation must name native run
[53294044877](https://github.com/edithatogo/mermaid/actions/runs/53294044877) and
the exact pending request above.

## Repairs

The browser gates now forward their existing seed to Mermaid's `handDrawnSeed`,
including security renders. The default remains `20261118`; valid browser seeds
are integers from 1 through 2147483647. Seed reporting precedes manifest checks
and browser launch. The diagnostic seeds were declared before results; a fixed
seed qualifies a finite rendering profile. Repeated physical geometry matched,
while asynchronous node insertion changed SVG byte order. Both captures remain.

Geometry and quality-matrix gates save the observed SVG before sampling and the
returned sample before evaluation. Each invocation owns a fresh directory under
`conductor/.runtime/browser-evidence/`. Reports retain input, seed, look/theme,
paths, byte lengths and SHA-256 values. Sampling failures retain their SVG without
inventing a sample; capture failures remain failures. The helper uses the
existing safe-output guard and exclusive file creation. Synthesis retains the
whole runtime. Independent review caught Installed's missing upload directory;
the existing step now includes it once with its other settings unchanged.

The marker sampler preserves analytic support selection, painted parts and
bounds. When Chromium rejects an exact boundary coordinate, it returns a nearby
native-painted witness inside the viewport and adds the full screen displacement
to the existing marker error. Four formerly rejected cross terminals move about
0.0000064414 pixels, explicitly charged to that error. The 0.1-pixel marker
ceiling, 2-pixel combined endpoint limit, sampling limits, predicates, corpus and
deadlines are unchanged. All 19 production endpoint drifts in the frozen earlier
captures remain failures.

## Test-first evidence

| Check                                     | Retained result                                 |
| ----------------------------------------- | ----------------------------------------------- |
| Seed forwarding                           | 10 new failures / 43 passes → 53 passes         |
| Inclusive maximum seed                    | 1 failure / 53 passes → 54 passes               |
| Setup-failure seed reporting              | 2 failures / 54 passes → 56 passes              |
| SVG/sample retention                      | 3 failures / 56 passes → 59 passes              |
| Retention helper/gate typecheck           | Exit 0                                          |
| Installed upload path                     | 1 failure → 1 pass                              |
| Final T03-10 binding                      | 3 failures among 14 tests → 14 passes           |
| Generated pages                           | All 42 current                                  |
| Native marker suite                       | 2 failures / 31 passes → 33 passes              |
| Corrected marker typecheck and formatting | Exit 0                                          |
| Eight retained SVG replays                | No unsupported markers; prior geometry retained |

The 59-case gate tests use explicit synthetic browser responses for control-flow
and retention verification. The 33-case marker suite uses Chromium 159.0.8154.6
with `RUN_BROWSER_TESTS=1`. Both final suites have zero failed, skipped or todo
cases. Local Python checks used 3.12.16. These checks do not replace native
production acceptance.

Independent reviews cover [seed wiring](./reviews/seed.json),
[retention](./reviews/retention.json), [marker precision](./reviews/marker.json)
and [provider continuity](./reviews/pending-provider-request.json). The
[root marker review](./reviews/root-marker.json) separately verifies source and
frozen captures. Earlier failures remain, including superseded `marker-final-*`
typecheck failure; final marker receipts are named `marker-corrected-*`.

## Failed native predecessor and durable evidence

[PR #8's audit](./predecessor/pr8-review.json) binds merge
`0c3f1979fc6a6e47347de4cfc7b3559629cf3bd5`, whose tree equals `3bb0aed`.
Installed run
[53296618973](https://github.com/edithatogo/mermaid/actions/runs/53296618973)
passed 35 of 36 tasks and failed T03-10 with 13 diagnostics across two cells.
Its [quality report](./predecessor/pr8-quality.json) remains exact. Lint and
autofix failed on four production `Smil` spelling errors, which the pending
provider is correcting. E2E recorded 3,480 passes and three skips across eight
executed shards. Unit recorded 9,024 passes, 17 skips and two todos, plus 53
additional passes. CodeQL, documentation and dependency checks executed and
passed. Argos was excluded by its upstream-only repository guard. These earlier
results do not transfer to this source or replace Conductor's zero-skip receipts.

The quality3 ZIP had 341 members and no SVG files. Its exact unseeded Manage
failure remains unreproduced; later renders cannot reconstruct that observation.
The new capture path closes this evidence gap for future executions.

[retained-evidence.json](./retained-evidence.json) indexes the compact exact-byte
receipts committed here. The complete
[mermaid-conductor-shared-browser-repairs-20270102.zip](https://chatgpt.com/library?file_id=libfile_fde3_f-d9954059ad308191a2978111d801cb39_605af75a60648191a02355f2b028b722&account_id=personal)
retains 587 indexed source/evidence files, diagnostic SVGs/samples, scripts and
the original failed Installed artifact. Its 8,956,151 bytes have SHA-256
`5a82a0e4d9cfd8fa2507e3b6ec0937530b48194b1489ee33fe7a619f72c15bff`.

The actual provider must finish its full-face production contact repair. Ordered
native gates, all 39 fresh receipts, final-source checks and an ordinary receiving
merge preserving phase ancestry remain required. This checkpoint closes no task.
