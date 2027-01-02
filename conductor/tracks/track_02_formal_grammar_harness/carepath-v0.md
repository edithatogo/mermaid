# Carepath v0 grammar and T02 implementation context

## Scope and authority

The owner explicitly requested completion of **T02 — Grammar and parser** and
reconciliation with Conductor and rcagent on 1 January 2027 (Australia/Brisbane).
This selects the existing `carepath` target named by T02-09–12. The starting
workspace is `a025d67d334c79c22b48913ea8fbdddfd414093f`; the receiving rcagent
base is `8d0af5f510376e99183b9f4a7f4f26e8b071bd13`.

This is a project-defined directed-graph language for synthetic engineering
examples. It represents supplied labels and relationships only. It does not
interpret clinical decisions, implement a clinical pathway standard or make
claims about patient care. The Mermaid 13 pedigree and Mermaid 12.4.1 external
diagram profiles keep their own code, semantics and evidence.

T02 owns parsing, semantic validation and database isolation in the pinned
Mermaid 12.3.0 source. Renderer/registration, actual bundle/browser acceptance
and provider execution remain T03/T04 work. No new runtime dependency is needed.

## Production registration refinement

The unreleased T03 production integration uses the document header
`carepath-beta`, as required for new diagrams by Mermaid's unchanged
[beta registration policy](../../../packages/mermaid/src/diagram-api/diagram-beta-policy.spec.ts).
The canonical diagram ID remains `carepath`. Bare `carepath` is rejected as a
document header; it remains a valid node identifier. The hyphenated
`carepath-beta` header is not an identifier and cannot name a node or edge endpoint.

The earlier unregistered T02 prototype used the `carepath` header. Its source
and historical qualification evidence remain unchanged. The current grammar,
fixtures and serialization below use the beta header and require fresh
source-bound validation before production qualification. No stable-header alias
is introduced by this unreleased integration refinement.

## Language

### Public beta header and internal grammar

The public Mermaid integration requires `carepath-beta`, following the existing
repository beta-diagram policy. The production parser also retains the original
bare `carepath` header for the frozen internal v0 grammar and its independent
qualification fixtures. Public detection does not accept that bare header.
`parser/carepath.beta.spec.ts` verifies this boundary explicitly. The original
contract is retained in
[`carepath-v0-original-contract.json`](../../acceptance/production-20270101/carepath-v0-original-contract.json).

The examples and grammar below describe that original internal contract.
Public user-facing examples use `carepath-beta`; neither header spelling changes
the graph model, metadata precedence or validation rules. The beta header token
is never a step identifier. Existing keyword identifiers such as `carepath` and
`step` remain valid where an identifier is expected.

### Original internal v0 language

One statement occupies one physical line. Spaces and tabs separate tokens.
Blank lines and `%%` comments, including trailing comments, are allowed.
Newlines may be LF, CRLF or CR. Leading blank/comment lines are permitted.
The first non-comment statement must be exactly the `carepath-beta` header.

```text
carepath-beta
title: "Synthetic example"
accTitle: "A two-step graph"
accDescr: "A supplied transition from Alpha to Beta."
step alpha "Alpha"
step beta "Beta"
alpha --> beta "Next"
```

The grammar, with insignificant spaces/tabs and comments omitted, is:

```text
document   = newline* "carepath-beta" (newline statement?)* EOF
statement  = "step" identifier string
           | identifier "-->" identifier string
           | "title:" string
           | "accTitle:" string
           | "accDescr:" string
identifier = [A-Za-z_][A-Za-z0-9_]*
string     = a JSON double-quoted string
```

Identifiers are case-sensitive. Bare `carepath` is an ordinary identifier;
`step` is also accepted where an identifier is expected. The `carepath-beta`
header is excluded from the identifier token category. A longer identifier such
as `stepper` must not be split into a keyword and suffix. Quoted labels support
Unicode, emoji, JSON escapes and escaped quotes. Unescaped control characters, malformed JSON escapes,
unquoted labels and incomplete statements are rejected. A quoted `%%` is text.
Every edge has an explicit quoted label; the empty string is allowed.

## Semantic model and validation

The observable snapshot has exactly these fields:

```json
{
  "nodes": [
    { "id": "alpha", "label": "Alpha" },
    { "id": "beta", "label": "Beta" }
  ],
  "edges": [{ "source": "alpha", "target": "beta", "label": "Next" }],
  "title": "Synthetic example",
  "accTitle": "A two-step graph",
  "accDescr": "A supplied transition from Alpha to Beta."
}
```

- Node and edge arrays preserve their respective declaration order.
- Step identifiers must be unique. A repeated identifier is an error, even if
  its label is unchanged. Prototype-like identifiers remain ordinary string data.
- Both endpoints must name declared steps. Forward references are valid: endpoint
  validation occurs after the complete document has been recognised.
- Directed cycles, self-loops and parallel edges are allowed; none implies a
  clinical action, temporal order or causal conclusion. Repeated identical edges
  remain separate declared edges in the snapshot.
- Metadata is optional and defaults to empty strings. Each metadata field may be
  declared at most once. Duplicate metadata is rejected rather than overwritten.
- Metadata uses the pinned Mermaid text sanitiser with instance-owned storage.
  Accessibility titles remove leading whitespace; accessibility descriptions
  remove indentation after newlines, matching the live common DB contract.
- Step and transition labels are plain text data and are preserved exactly.
  A future renderer must use safe text output; T02 does not render labels as HTML.
- A header-only document is valid and produces the empty snapshot.

The production visitor builds a typed model and rejects duplicate identifiers,
duplicate metadata and missing endpoints before applying it. Every parse starts
from a cleared database. A failed parse leaves that database empty, with no stale
or partially accepted graph. Snapshots and collection accessors return detached
values; modifying them cannot alter the stored model.

## Production interfaces and diagnostics

Use the actual `runChevrotainParse` helper. `createCarepathParser(db)` returns a
Mermaid `ParserDefinition` bound to that exact `CarepathDb`, including `parser.yy`.
Its lexer, parser and visitor are owned by the binding; repeated parses reuse
that instance's analysed grammar. Independent bindings share no parse buffer or
model state. A renderer-bearing `DiagramDefinition` belongs to T03.

The CST entry rule is `document`; `createCarepathVisitor(parser).visit(cst)`
returns the model. `buildCarepathModel(statements)` validates semantic references.
`CarepathDb.replaceModel(model)` stores detached graph data and sanitised metadata.

`CarepathParseError` exposes one-based `line` and `column`, plus zero-based UTF-16
`offset` and exclusive `endOffset`. Lexical positions come from actual lexer
diagnostics, syntax positions from actual parser tokens, EOF from the source end,
and semantic positions from the relevant identifier/metadata token. Error
messages are not parsed to invent location fields.

## Ownership and verification

The T02 integration lane owns this contract, task catalogue/generated pages,
database/helper binding, test compilation boundaries, hosted qualification and
receiving records. The grammar worker owns the tokens, lexer, CST parser, visitor,
model builder and their production tests. The validation worker owns independent
cases, adapter, serializer and manifest. Interface changes require integration
agreement before another worker consumes them.

Tests must discriminate against the real missing or incorrect implementation.
Freeze independent expected models before using parser output. Cover forward and
missing references, duplicate identifiers/metadata, cycles, ordering, escaping,
newline variants, prototype-like identifiers, detached snapshots, clear/reuse,
interleaved instances and lexical/syntactic/EOF locations.

Run the existing grammar, 1,000-case valid-input/1,000-mutation fuzzer and database
isolation gates against the production adapter. Preserve the 15 ms parse ceiling,
fixed seeds and all prior gates. Run production Vitest tests, direct source and
validation typechecks, the canonical build and built-package type checks. Hosted
acceptance must retain current receipts for all 34 applicable implemented tasks,
including T02-09–12; no fixture receipt can stand in for the new production gate.

The standalone Node qualification adapter initialises a real DOM using the
already locked jsdom dependency before loading Mermaid's sanitiser. It uses the
existing Vite schema plugin to load the production configuration defaults, then
closes the non-listening module loader. This preserves the actual source imports
and sanitiser. Validation dependencies stay outside emitted production declarations
and receive an explicit typecheck of their own.

The focused Vitest configuration retains the production jsdom setup and schema
plugin, limits worker concurrency, and checks source types through the separate
mandatory TypeScript gates. The complete upstream unit workflow remains required.

## Reconciliation and rollback

Retain failed attempts and historical source-a025 evidence unchanged. Mark tasks
complete only from current source-bound receipts and reviewed hosted results.
Advance rcagent's real submodule Gitlink and workspace records together after
source qualification, then run its actual receiving workflow and protected PR
checks. Keep whole-diagram acceptance and provider execution unestablished.
Rollback is a reviewed revert/pin change preserving both evidence histories.
