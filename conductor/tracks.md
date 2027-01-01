# Implementation and diagram tracks

This registry distinguishes infrastructure delivery from acceptance of a generated diagram. `[ ]` means pending, `[~]` means in progress, `[x]` means verified and recorded, and `[!]` means blocked. Individual plans contain the supporting evidence and outstanding requirements.

## Infrastructure

These canonical `- [ ] **Track: ...**` entries are discoverable by Conductor's
`conductor-status` skill. The registry uses the native pending marker for
blocked work and records the reason in each track's `metadata.json` and plan.

- [x] **Track: track_01_context_engine_ast** — [Context extraction and bootstrap](./tracks/track_01_context_engine_ast/index.md). All eight atomic infrastructure tasks passed in the authentic pinned checkout; see the dated installed acceptance record.
- [~] **Track: track_02_formal_grammar_harness** — [Grammar harness](./tracks/track_02_formal_grammar_harness/index.md). All twelve tasks passed at `842108e89f36bc0fdc6cc97d4660fff9fae9fd21`, including the production Carepath lexer, parser, DB and unchanged grammar/fuzz/isolation gates. See the [manual production checkpoint](./acceptance/carepath-20270101/README.md).
- [~] **Track: track_03_geometry_visual_quality** — [Geometry, visual, security and bundle gates](./tracks/track_03_geometry_visual_quality/index.md). All ten tasks passed at the same qualified source, including native registration, four actual Chromium geometry fixtures, 32 look/theme/fixture cells and the real release-bundle comparison.
- [~] **Track: track_04_autonomous_mermaid_skill** — [Orchestration and skill](./tracks/track_04_autonomous_mermaid_skill/index.md). Harness verified; real provider-driven execution pending.

Current receiving state: the combined source has reopened the affected task contracts and requires fresh native qualification. The completed manual source cited above and the separate provider-qualified `3eb2d12f` remain historical checkpoints.

## User-triggered diagram tracks

The manual Carepath checkpoint completes the requested implementation tasks T02-09,
T02-10, T02-11 and T03-09 and the provider-independent qualification profile. It
does not accept provider tasks T04-07–09 or change the separate provider lane,
capability registry or provider archive. T04-10–12 remain portable-overlay tasks.
The checkpoint's implementation revision and the later documentation/receiving
revisions have separate evidence.

The controller appends a registry entry for each accepted request. It derives a unique `diagram_` track identifier from the diagram name, time, and specification hash, then creates its specification, plan, metadata, context slice, and gate report. No diagram track has been accepted by this initial infrastructure delivery.

A new track begins with four pending phases: context, grammar, layout, and quality. Its capability description must identify the implemented syntax and topology, and its status must reflect the last executed gates. A verified completion entry links to the archived track and commit evidence; a blocked entry retains the reason and failed command. Do not manually add a completed capability merely because the intended source files exist.

## Archive

Completed diagram tracks are retained under `conductor/tracks/archive/`. Archiving preserves specifications, plans, metadata, source fingerprints, attempt diagnostics, and verification reports. It does not erase failed attempts or imply that a change was published upstream.

- [x] **Track: diagram_carepath_20270102_7a5e486a** — carepath. [Track](./tracks/archive/diagram_carepath_20270102_7a5e486a/index.md) · [Accepted capability](./capabilities.json)
