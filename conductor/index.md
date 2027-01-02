# Mermaid diagram synthesis: project context

This directory is the versioned source of project intent, interface evidence, acceptance criteria, and implementation status. Read this index, the technical stack, and the workflow before planning or changing source.

## Project records

- [Installed rcagent engineering workspace](./installation.md)
- [Historical Carepath quality5 provider acceptance](./acceptance/quality5-20270102/README.md)
- [Historical quality4 provider acceptance](./acceptance/reconciliation-20270101/README.md)
- [Original installed infrastructure acceptance](./acceptance/20261231/README.md)
- [Qualified manual Carepath production checkpoint](./acceptance/carepath-20270101/README.md)
- [Product vision and goals](./product.md)
- [Functional and verification requirements](./requirements.md)
- [Architecture and context boundaries](./design.md)
- [Engineering and autonomy guidelines](./product-guidelines.md)
- [Pinned source and technical stack](./tech-stack.md)
- [Execution and verification workflow](./workflow.md)
- [Chevrotain parser conventions](./code_styleguides/chevrotain-parser.md)
- [Database state isolation](./code_styleguides/db-state-isolation.md)
- [D3 and Rough.js renderer conventions](./code_styleguides/d3-rough-renderer.md)
- [Implementation and diagram tracks](./tracks.md)
- [Atomic task queue and execution instructions](./tasks/README.md)
- [Machine-readable task dependency contracts](./task-catalog.json)
- [Extracted live AST contracts](./ast-contracts.json)
- [Accepted diagram capabilities](./capabilities.json)
- [Primary sources and pinned files](./sources.md)

## Current qualified Usecase checkpoint

Native run `53319876297` verified all 39 installed tasks at source `c10f6514762ce7debdadac62f5f8052945245b85`
(tree `ddf224648d250c72da1c66a7a07ab701ac88d88e`) and passed independent archive admission.
T02-09–12, T03-09–10 and T04-07–09 are complete against that exact checkpoint.
The original 30 infrastructure tasks and all earlier successes and failures remain preserved.

Actual provider phase acceptance remains bound to run `53306564930` and the unchanged
Usecase archive. This fresh run is a completed-checkpoint replay; it did not call a provider.
Track 04 remains in progress for portable-overlay tasks T04-10–12.

Qualified native checkpoint only; this later record commit, protected Mermaid receiving and the rcagent gitlink require separate current checks.

[Source-bound acceptance evidence](./acceptance/usecase-receiving-20270102/canonical-closeout-20270103/README.md) · [Native run](https://github.com/edithatogo/mermaid/actions/runs/53319876297)

## Historical operating position before installed-task closeout

The current production target is the existing `usecase-beta` implementation.
The original 30 infrastructure qualifications and historical Carepath receipts
are preserved. T02-09–12, T03-09–10 and T04-07–09 require fresh exact-source
Usecase qualification; no historical Carepath result completes these current
contracts. See the [current task registry](./tracks.md) and
[Usecase production contract](./tracks/track_02_formal_grammar_harness/usecase-production-20270102.md).

### Historical Carepath qualification

Carepath passed all 39 installed tasks in native run `53233919341` at `11c7e48ecb8a6888e2685cc33a0e6db92f089cb7`. The [quality5 acceptance record](./acceptance/quality5-20270102/README.md) binds the actual provider response, all ten ordered controller gates, the independent six-gate replay, eight production browser fixtures, 64 matrix cells and fresh task receipts. Tracks 02 and 03 are complete against that checkpoint. Track 04 has accepted installed tasks T04-01–09 and remains in progress overall for the separate portable-overlay tasks T04-10–12.

The original 30 infrastructure tasks and existing pedigree and clinical implementation histories are preserved. The [quality4 records](./acceptance/reconciliation-20270101/README.md), failed manifest lint and prior phase receipts remain historical evidence. Completed-checkpoint replay 53237700558 and ordinary Mermaid PR #6 receiving produced 33247f05f47633f23fcce7fa0c489fc497085911. Protected rcagent PR #383 received that historical source at fba5fb4e60b7c90e3e8930f888af702acb4606a8. Current Usecase receiving remains separate.

### Historical qualification

The installed infrastructure and manually implemented Carepath grammar, database, renderer and native registration passed the 36-task hosted profile at source `842108e89f36bc0fdc6cc97d4660fff9fae9fd21`. Track 02's twelve tasks and Track 03's ten tasks are complete against that source. The [Carepath checkpoint](./acceptance/carepath-20270101/README.md) retains all 36 receipts, actual Chromium geometry and quality results, and the release-bundle comparison.

Carepath is a project-defined labelled directed multigraph for synthetic engineering examples; it establishes no clinical interpretation or clinical pathway standard. Manual production grammar and rendering acceptance are true. Provider invocation and broad provider-driven production-diagram acceptance remain false for this profile. T04-07–09 and the separate provider lane retain their own acceptance requirements; the capability registry and provider archive are unchanged by this checkpoint. T04-10–12 remain portable-overlay work.

The checkpoint binds the verified implementation revision, not its own later documentation commit. Publication of that later commit and downstream rcagent receiving require their own exact-source checks. A blocked or absent check never satisfies an acceptance requirement.

The pinned Conductor upstream now supplies agent skills. The bootstrap installs that submodule and creates a separate Gemini compatibility bridge; it does not rewrite the upstream plugin. Existing project instructions remain in place.
