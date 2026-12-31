# Autonomous Mermaid.js Diagram Synthesizer and Verification Harness

## Purpose

Help Mermaid contributors, staff engineers, and coding agents turn a short syntax sketch or natural-language description into a locally encapsulated diagram implementation, together with reproducible evidence about its parser, state, renderer, accessibility, security, and loading behaviour.

The target is the Mermaid monorepo's `packages/mermaid` package. Generated diagram code belongs in one new directory under `packages/mermaid/src/diagrams/`. Core registration and configuration edits are limited to the new diagram. Syntax documentation belongs in `packages/mermaid/src/docs/syntax/`; the repository's root `docs/` output is generated and is not the authoring location.

## Users and outcomes

Contributors receive consistent parser and renderer structure, fixture generation, machine-readable diagnostics, and a bounded repair loop. Maintainers receive source hashes, independent model expectations, build evidence, and a versioned record of what passed. Coding agents receive a small contract slice for the phase they are implementing rather than an unrestricted copy of the repository.

The seven implementation responsibilities are lexical recognition, grammar recognition, model construction, state ownership, layout/rendering, theme styles, and diagram discovery/integration. These responsibilities require more than seven physical files. The requested implementation has twelve production files: six parser files plus types, DB, renderer, styles, definition, and detector. Validation adapters, tests, examples, documentation, and a changeset are additional artifacts.

## Product capabilities

- Extract actual Mermaid interfaces and helper signatures, with source hashes and source revision.
- Select a reference layout from `usecase`, `pie`, `timeline`, or `treemap`.
- Qualify a Chevrotain parser without rewriting existing JISON or Langium infrastructure.
- Check generated semantic expectations independently of the production parser.
- Exercise fresh DB instances, reused instances, clears, and asynchronous interleaving.
- Audit rendered SVG geometry and all eight look/theme combinations.
- Check hostile inputs, accessibility, and the measured eager bundle delta.
- Create, update, commit, resume, and archive a Conductor diagram track automatically when its required gates pass.

## Acceptance boundaries

Automation replaces routine phase-confirmation questions. It does not make tests into mathematical proofs or confer permission to publish to upstream. The synthesizer requires an actual configured implementation provider; a deterministic controller alone cannot infer and implement arbitrary diagram semantics.

A successful result is a complete diagram and its recorded gate evidence. A valid blocked result records the unmet condition, diagnostic data, attempted repairs, and next executable verification step. Empty modules, adapter-only demonstrations, skipped browser tests, and fabricated receipts are not accepted diagrams.

The first release targets the four declared topology families. Accuracy, reproducibility, state ownership, and useful diagnostics take priority over a universal promise to finish any diagram within minutes.
