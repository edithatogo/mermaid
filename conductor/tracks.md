# Implementation and diagram tracks

This registry distinguishes infrastructure delivery from acceptance of a generated diagram. `[ ]` means pending, `[~]` means in progress, `[x]` means verified and recorded, and `[!]` means blocked. Individual plans contain the supporting evidence and outstanding requirements.

## Infrastructure

These canonical `- [ ] **Track: ...**` entries are discoverable by Conductor's
`conductor-status` skill. The registry uses the native pending marker for
blocked work and records the reason in each track's `metadata.json` and plan.

- [x] **Track: track_01_context_engine_ast** — [Context extraction and bootstrap](./tracks/track_01_context_engine_ast/index.md). All eight original tasks preserved and freshly requalified within the 39-task installed profile.
- [x] **Track: track_02_formal_grammar_harness** — [Grammar harness](./tracks/track_02_formal_grammar_harness/index.md). All twelve tasks accepted at `11c7e48ecb8a6888e2685cc33a0e6db92f089cb7` in native run `53233919341`; see the [quality5 provider acceptance](./acceptance/quality5-20270102/README.md).
- [x] **Track: track_03_geometry_visual_quality** — [Geometry, visual, security and bundle gates](./tracks/track_03_geometry_visual_quality/index.md). All ten tasks accepted at the same checkpoint, with eight Chromium geometry fixtures, 64 matrix cells, finite security cases and actual source-bound bundle measurements.
- [~] **Track: track_04_autonomous_mermaid_skill** — [Orchestration and skill](./tracks/track_04_autonomous_mermaid_skill/index.md). Installed tasks T04-01–09 accepted through the actual provider/controller sequence; portable-overlay tasks T04-10–12 remain pending outside installed scope.

Current qualification state: all 39 installed tasks passed at `11c7e48ecb8a6888e2685cc33a0e6db92f089cb7` in native run `53233919341`. The later authored record replay, ordinary expected-head merge on the unprotected Mermaid receiving branch and protected rcagent gitlink receiving remain pending. The earlier manual, provider-qualified `3eb2d12f` and quality4 `031ca228` sources retain their historical records.

## User-triggered diagram tracks

The Carepath provider track completed guarded quality attempt 5 and is archived at the qualified checkpoint above. Its installed acceptance includes all requested T02-09–12, T03-09–10 and T04-07–09 tasks; the quality4 acceptance and earlier failures remain historical evidence.

### Historical manual checkpoint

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
