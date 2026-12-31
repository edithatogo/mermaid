# Mermaid diagram synthesis: project context

This directory is the versioned source of project intent, interface evidence, acceptance criteria, and implementation status. Read this index, the technical stack, and the workflow before planning or changing source.

## Project records

- [Installed rcagent engineering workspace](./installation.md)
- [Current installed acceptance](./acceptance/20261231/README.md)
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

The delivered code is an executable infrastructure implementation with local fixture evidence. It is not an accepted new Mermaid diagram. Browser execution and a complete provider-driven Mermaid synthesis run require their own successful evidence before a diagram track can be completed. A blocked or absent check never satisfies an acceptance requirement.

The pinned Conductor upstream now supplies agent skills. The bootstrap installs that submodule and creates a separate Gemini compatibility bridge; it does not rewrite the upstream plugin. Existing project instructions remain in place.
