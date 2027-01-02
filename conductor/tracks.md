# Implementation and diagram tracks

This registry distinguishes infrastructure delivery from acceptance of a generated diagram. `[ ]` means pending, `[~]` means in progress, `[x]` means verified and recorded, and `[!]` means blocked. Individual plans contain the supporting evidence and outstanding requirements.

## Infrastructure

These canonical `- [ ] **Track: ...**` entries are discoverable by Conductor's
`conductor-status` skill. The registry uses the native pending marker for
blocked work and records the reason in each track's `metadata.json` and plan.

- [x] **Track: track_01_context_engine_ast** — [Context extraction and bootstrap](./tracks/track_01_context_engine_ast/index.md). All eight original infrastructure tasks and their historical qualification evidence are preserved.
- [~] **Track: track_02_formal_grammar_harness** — [Grammar harness](./tracks/track_02_formal_grammar_harness/index.md). T02-09–12 now require the existing production Usecase implementation. The earlier Carepath qualification at `031ca2280acb34db2d10986f07a89b50ec4dd523` remains [historical evidence](./acceptance/reconciliation-20270101/README.md).
- [~] **Track: track_03_geometry_visual_quality** — [Geometry, visual, security and bundle gates](./tracks/track_03_geometry_visual_quality/index.md). T03-09–10 require real Usecase rendering and full measurements, including composite actors and external labels. Prior Carepath measurements remain historical.
- [~] **Track: track_04_autonomous_mermaid_skill** — [Orchestration and skill](./tracks/track_04_autonomous_mermaid_skill/index.md). T04-07–09 require actual Usecase provider execution and current source-bound acceptance. Portable-overlay tasks T04-10–12 remain outside installed scope.

Current qualification state: 30 earlier infrastructure qualifications are preserved;
the nine active production contracts are pending qualification against Usecase.
The current owner excludes illustrative Carepath acceptance. Historical 39-task
Carepath receipts remain intact and do not qualify the current production target.
Protected source receiving and the exact rcagent gitlink remain separate gates.

## User-triggered diagram tracks

The reconciled Carepath provider track remains archived. The new
[Usecase production specification](./tracks/track_02_formal_grammar_harness/usecase-production-20270102.md)
preserves the existing diagram and requires actual sequential provider execution,
native tests and complete browser/build acceptance before any completion claim.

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

- [~] **Track: diagram_usecase_20270102_78011916** — usecase. [Track](./tracks/diagram_usecase_20270102_78011916/index.md)
