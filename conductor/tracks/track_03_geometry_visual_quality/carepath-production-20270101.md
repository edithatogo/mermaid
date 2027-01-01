# Carepath production integration — 1 January 2027

## Qualified manual production checkpoint

Hosted [run 53166687532](https://github.com/edithatogo/mermaid/actions/runs/53166687532)
passed all 36 provider-independent tasks at
`842108e89f36bc0fdc6cc97d4660fff9fae9fd21` (tree
`5e1f7e24821240b720faaed4c1de2039df589994`). The four requested implementation
tasks, all twelve T02 tasks and all ten T03 tasks are complete against that source.
The [dated checkpoint](../../acceptance/carepath-20270101/README.md) retains the
original selected reports and all 36 receipts, source fingerprints, member hashes,
review evidence and failed-attempt references.

Actual Chromium passed four geometry fixtures and all 32 look/theme/fixture
cells with zero diagnostics or violations; minimum measured contrast was
7.867507:1. The actual release comparison added 489 bytes against the unchanged
strict 500-byte budget. All 163 harness tests and 294 Carepath tests passed without
failed, pending or todo cases. Separate Unit Tests and Lint workflows also passed
at that exact source.

Manual production grammar and rendering acceptance are true. Provider invocation
and broad provider-driven production-diagram acceptance remain false for this
profile. Provider tasks T04-07–09, the separate provider lane and its archive retain
their own requirements; T04-10–12 remain portable-overlay work. This checkpoint
does not change the capability registry or establish clinical semantics.

The qualified revision above precedes this documentation checkpoint. Publication
of the later checkpoint commit and downstream rcagent receiving require their own
exact-source checks. The earlier attempts below remain historical failures.

## Scope and source

The owner requested T02-09, T02-10, T02-11 and T03-09: connect the tooling
to a concrete production diagram. This continuation began from the implementation at
`1bf6d9851eb8b90faeec0e7c42e0c756839551c4` and its
[v0 contract](../track_02_formal_grammar_harness/carepath-v0.md).
Carepath is a project-defined labelled directed graph for synthetic engineering
examples. It establishes no clinical interpretation or clinical pathway standard.

The earlier grammar implementation and failed attempts remain intact. Its
[hosted run 53141893268](https://github.com/edithatogo/mermaid/actions/runs/53141893268)
passed all 34 implemented tasks. Its separate unit run found missing diagram
fixtures/triage metadata and accidental collection of Node-only validation
support modules as in-source browser tests. This continuation repairs those
integration gaps and adds rendering.

## Ownership and implementation

The renderer lane owns renderer, styles, definition, lazy detector and registration.
An independent test lane owns native-entry, detector and renderer regressions.
The integrator owns task scope, fixtures, documentation, validation manifest,
hosted workflow and receipts. T03-09 now names actual production tests and
supporting metadata, replacing its older scaffold-only test instruction.

Reuse existing Dagre, SVG/D3, Rough.js and global Mermaid configuration.
No dependency or diagram-specific configuration key is added. Retain cycles,
self-loops, parallel edges, Unicode/multiline plain labels and header-only input.
Keep parser, database and metadata together through the real Mermaid lifecycle.
Measure text before layout and include titles in final bounds. Both looks retain
stable semantic node and edge identifiers, scoped SVG ownership, theme-derived
colours and accessible title/description metadata.

The native-entry regression also exposed legacy entity preprocessing changing
literal JSON labels before Carepath receives them. The integrator owns a narrow
`DiagramDB.literalText` opt-in at input encoding and SVG output decoding;
Carepath opts in. Existing diagrams retain the default legacy behaviour, and
SVG sanitisation remains unchanged. The earlier information-losing transform
cannot be reversed exactly inside the parser. Keep literal sentinel, entity and
style-like label regressions at the real public entry points.

The paired `ExternalDiagramDefinition.literalText` flag preserves quoted JSON
strings before lazy loading, including directive-shaped text and HTML-looking
labels. Genuine directives outside strings keep their existing meaning. This
early capability and the DB capability must remain aligned. Unknown diagram
types follow the existing public error path.

The renderer checks every node/edge label and all three metadata fields before
mutating SVG. XML 1.0-disallowed code points produce a field-specific error;
JSON parsing and DB storage retain their broader character contract. Displayed
CRLF/CR and node/edge accessible names normalize to LF. No unsupported character
is silently replaced. Preserve the actual failing public-entry regressions for
quoted directives and XML characters alongside their corrected results.

Mermaid 13 pedigree, the external Mermaid 12.4.1 investigation package, and the
BPMN successor retain separate ownership and qualification.

## Verification and receiving

Preserve the native `mermaid.parse` failure before registration exists. Execute
production tests, strict source/validation/built types, native inventories and
AST lint. T02-12 remains a hard dependency, with unchanged seed, 1,000 valid
cases, 1,000 mutations and strict 15 ms ceiling. Refresh task receipts after
final integration; do not infer acceptance from inherited green tests.

Capture the real release-build baseline before adding renderer/detector and use
identical build options for the candidate. Exercise the built Mermaid module's
geometry, eight look/theme cells, accessibility, contrast and existing defensive
strict/loose checks. T03-10 requires complete browser and lazy-bundle evidence.
Retain failures and blocked results. Provider tasks T04-07–09 remain separate.

Three source-bound agent reviews cover acceptance, evidence integrity and
scope/privacy. Agent agreement does not establish human or clinical independence.
Advance rcagent's Gitlink after exact-source hosted qualification, followed by
its own receiving checks. Rollback is a reviewed revert/pin change retaining
both evidence histories.

## Integration refinements from the first production run

The exact-source [run 53151978611](https://github.com/edithatogo/mermaid/actions/runs/53151978611)
at `32b4ae66f141de9fe543a61c74780db392a75c5d` passed the four requested
implementation tasks and 35 of 36 provider-independent tasks. T03-10 stopped
before geometry measurement because the CLI-transformed browser callback
referenced a host-only function-name helper. Preserve that original failed
artifact and exercise the actual CLI serialization boundary in its regression.
A passing Vitest transform alone does not establish this boundary's correctness.

The separate full upstream unit and PR lint runs found missing examples and
shared SVG-ID fixtures, the new-diagram beta-header requirement, and stale
generated documentation. The current unreleased contract is refined to require
`carepath-beta`; the canonical diagram ID remains `carepath`. Reject the bare
prototype header, retain `carepath` as a valid step identifier, and reject
hyphenated identifiers. Update the lexer, grammar, detector, fixtures, examples,
and both source and generated documentation together. Do not change the frozen
beta-policy lists or exclude Carepath from existing completeness checks.

T03-09 includes the actual examples, beta-policy, and cross-diagram SVG-ID
inventory suites in addition to triage and e2e inventory checks. The original
source commits and their acceptance artifacts remain historical evidence;
new qualification must bind the revised syntax and complete current source.

The expanded native inventories consume the real built Mermaid package and
render existing canvas-backed diagrams. T03-09 builds the packages before those
checks; installed acceptance rebuilds only the already-pinned, allowlisted
`canvas` dependency after its script-disabled dependency install. The initial
local run retained its stale-build and missing-native-canvas failures. These
are environment prerequisites, not reasons to exclude existing diagrams.

## Label ownership refinement from actual Chromium

The [run 53155971529](https://github.com/edithatogo/mermaid/actions/runs/53155971529)
at `fe4ff83d4d7ffb9b94f907e68f528996c80a9f17` passed 35 of 36 tasks,
including the four requested implementation tasks. Chromium rendered all four
production fixtures and sampled every expected node, label and edge. The CLI
loading defect was resolved. Geometry then rejected seven edge labels and four
visible titles because its original ownership model assumed every text element
was inside a node. Node labels passed; all eleven diagnostics were
`UNBOUND_LABEL`. The original failed artifact remains evidence, and the later
matrix and bundle-audit commands did not run in that attempt.

The revised geometry contract distinguishes node, edge and diagram-title
ownership. Preserve node-label containment, actual edge endpoints, every
visible label, the original fixture counts and all numerical budgets. Explicit
edge/title references must resolve to their real sampled owners; their text is
bounded by the measured SVG viewport and checked against node shapes and other
labels. Missing or contradictory ownership remains a failure. New arithmetic,
CLI-sampling and renderer regressions establish the behavior before fresh
hosted production qualification. Synthetic or VM checks do not replace the
actual Chromium gate.

At the same source commit, the separate
[Unit Tests run 53155971523](https://github.com/edithatogo/mermaid/actions/runs/53155971523)
found the missing beta documentation registry entry. Add Carepath to that
registry and its standard source/generated warning,
then include the unchanged beta documentation consistency test in T03-09. Its
retained local RED/GREEN pair changes from 71 passed/one failed to 72 passed,
with the same test bytes and no skipped cases.

## SVG matrix API compatibility

The [run 53161935055](https://github.com/edithatogo/mermaid/actions/runs/53161935055)
at `551ccb403b0f62ff1564940d4de151f288afbe9b` reached actual Chromium but
stopped in the harness suite: 114 tests passed and five browser cases failed
because valid SVG transforms were rejected before geometry checks. The native
Carepath suite passed 294 tests locally, the rebuilt native inventories passed
245, and the separate full upstream unit and lint workflows passed. Preserve
the failed browser artifact; no production task or matrix result was reached
in that hosted attempt.

Chromium's [SVG interface](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/third_party/blink/renderer/core/svg/svg_graphics_element.idl)
declares `getCTM()` and `getScreenCTM()` as returning the legacy six-coefficient
[`SVGMatrix`](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/third_party/blink/renderer/core/svg/svg_matrix.idl),
which has no `is2D` property. The
compatibility check must accept that API while rejecting a present flag unless
it is exactly `true`. Keep the finite-coefficient, nonzero-determinant and
unsupported CSS transform checks. Exercise both matrix API shapes, invalid
matrices and actual affine coordinates through the existing CLI regression;
the unchanged Chromium cases remain the integration gate.

## Accessible role fallback compatibility

The [run 53163469658](https://github.com/edithatogo/mermaid/actions/runs/53163469658)
at `94561d4564ff2b2324f79f03d1f1ad62a272c5e4` passed all 120 harness tests,
294 Carepath tests, the four requested implementation tasks and all four actual
production geometry fixtures. It retained 35 of 36 passing task receipts because
the quality checker rejected Mermaid's existing `graphics-document document`
role value in each of the 32 look/theme/fixture cells. Every cell had associated,
nonempty title and description metadata. The minimum measured contrast was
7.8675:1; the actual release comparison added 489 bytes against the strict
500-byte budget. These results do not turn the failed quality gate into a pass.

The [WAI-ARIA Graphics Module](https://www.w3.org/TR/graphics-aria-1.0/#graphics-document)
explicitly describes the `document` fallback used by Mermaid's unchanged
accessibility helper. Role values are ordered token lists, so the quality check
must preserve the primary `graphics-document` requirement while accepting
fallback tokens after it. An earlier conflicting role must not be admitted by
a substring or unordered membership check. Preserve title/description
association checks, axe results, contrast, geometry and bundle limits. Retain
the original failed artifact and require fresh hosted qualification after the
focused role-list regression.
