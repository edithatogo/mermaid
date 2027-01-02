# Mermaid diagram synthesis: project context

This directory is the versioned source of project intent, interface evidence, acceptance criteria, and implementation status. Read this index, the technical stack, and the workflow before planning or changing source.

## Project records

- [Installed rcagent engineering workspace](./installation.md)
- [Current reconciled provider acceptance](./acceptance/reconciliation-20270101/README.md)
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

## Operating position

The reconciled Carepath source passed all 39 installed tasks in native run `53185496284` at `031ca2280acb34db2d10986f07a89b50ec4dd523`. The [current acceptance record](./acceptance/reconciliation-20270101/README.md) binds the actual provider response, all ten ordered gates, eight production browser fixtures, 64 matrix cells and fresh task receipts. Tracks 02 and 03 are complete against that checkpoint. Track 04 has accepted installed tasks T04-01–09 and remains in progress overall for the separate portable-overlay tasks T04-10–12.

The original 30 infrastructure tasks and both incoming implementation histories are preserved and requalified. The later documentation commit, source merge and rcagent receiving require their own exact-source evidence.

### Historical qualification

The installed infrastructure and manually implemented Carepath grammar, database, renderer and native registration passed the 36-task hosted profile at source `842108e89f36bc0fdc6cc97d4660fff9fae9fd21`. Track 02's twelve tasks and Track 03's ten tasks are complete against that source. The [Carepath checkpoint](./acceptance/carepath-20270101/README.md) retains all 36 receipts, actual Chromium geometry and quality results, and the release-bundle comparison.

Carepath is a project-defined labelled directed multigraph for synthetic engineering examples; it establishes no clinical interpretation or clinical pathway standard. Manual production grammar and rendering acceptance are true. Provider invocation and broad provider-driven production-diagram acceptance remain false for this profile. T04-07–09 and the separate provider lane retain their own acceptance requirements; the capability registry and provider archive are unchanged by this checkpoint. T04-10–12 remain portable-overlay work.

The checkpoint binds the verified implementation revision, not its own later documentation commit. Publication of that later commit and downstream rcagent receiving require their own exact-source checks. A blocked or absent check never satisfies an acceptance requirement.

The pinned Conductor upstream now supplies agent skills. The bootstrap installs that submodule and creates a separate Gemini compatibility bridge; it does not rewrite the upstream plugin. Existing project instructions remain in place.
