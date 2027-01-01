# Carepath production integration — 1 January 2027

## Scope and source

The owner requested T02-09, T02-10, T02-11 and T03-09: connect the tooling
to a concrete production diagram. Continue the existing implementation at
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
