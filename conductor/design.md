# Four-stage architecture

## Execution model

The controller is deterministic about file scope, gate order, retry counts, state transitions, and evidence. Synthesis is supplied by a configured model or external worker. The controller serializes a different context slice for each stage and accepts only complete file contents with exact prior SHA-256 preconditions.

The phrase phase air-gapping refers here to context separation. It is not an operating-system sandbox or a physical network air gap. A configured hosted model receives the stage request; a command worker runs with the executor's permissions. Do not claim an isolation property stronger than the actual deployment supplies.

The controller performs these stages in order:

| Stage             | Inputs                                                             | Outputs                                                                          | Required gates                                                                   |
| ----------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Context compiler  | Live Mermaid source, technical stack, requested spec, style guides | AST contracts, topology selection, scoped context, unmodified bundle baseline    | Contract existence, source freshness, valid topology, baseline build             |
| Grammar architect | Grammar contracts, parser/DB guides, grammar-owned current source  | Parser components, typed model, instance DB, adapter, tests                      | AST lint, self-analysis, semantic fuzzing, isolation, diagram tests              |
| Layout engine     | Layout contracts, renderer guide, selected topology exemplar       | Renderer, styles, definition, detector, registration, configuration              | Earlier gates, config generation, repository type checks, build, geometry        |
| Quality hardener  | Quality contracts, current diagram, prior diagnostic reports       | Repaired implementation, matrix/security/bundle evidence, syntax docs, changeset | All earlier gates, eight look/theme cells, accessibility, security, bundle delta |

## Stage 1: context compiler

`extract-ast-contracts.ts` uses ts-morph to read `DiagramDefinition`, `DiagramDB`, `DiagramDBBase`, `ParserDefinition`, renderer/discovery types, `MermaidConfig`, parser and viewport helpers, and accessibility helper signatures. The artifact includes each source path and hash, the Git revision, dependency declarations, and the lockfile hash.

The pinned source does not export one authoritative `ThemeVariables` interface from `diagram-api`. The extractor therefore records a derived alias to the live default theme's `getThemeVariables` return type. Its provenance explicitly identifies the derivation rather than inventing an upstream interface.

`route-exemplar.ts` maps `DirectedGraph` to `usecase`, `ProportionalChart` to `pie`, `SequentialGrid` to `timeline`, and `NestedHierarchy` to `treemap`. An explicit topology takes precedence. Otherwise deterministic keyword rules must identify exactly one topology. Ambiguous or unmatched requests stop with a diagnostic so the implementing agent can supply a justified explicit topology.

The router verifies stored contract hashes against current source. The grammar slice contains parser/DB context and no renderer exemplar. Layout slices contain relevant renderer, styles, definition, detector, and type declarations. Large exemplar bodies can be represented by declarations and signatures; the artifact identifies which bodies were omitted. Reference code is evidence, not permission to copy an old parser architecture.

## Stage 2: grammar architect

The grammar adapter supplies the actual ordered token vocabulary, a fresh lexer, a fresh parser, a fresh DB, production parse entry, independent expected-model generator, serializer, feature cases, and negative cases. The adapter types live in `scripts/lib/grammar-contracts.ts`.

Construct the `CstParser` normally: register its rules, then invoke `performSelfAnalysis()` once in its constructor. The verifier creates the parser and inspects its analysis results. It must not call self-analysis a second time on an initialized parser. Disabling validation is a failure.

The bidirectional fuzzer compares the production parse snapshot with an independently generated expected model, checks serialization, and applies token mutations. It records deterministic seeds and failure details. A supervised process bounds runtime even when parsing blocks synchronously; `Promise.race()` alone would not stop a blocked V8 thread.

State checks reuse DBs sequentially and interleave multiple instances in one V8 isolate. JavaScript `Promise.all` provides asynchronous interleaving, not simultaneous execution of synchronous JavaScript. These checks target shared mutable metadata as well as node and edge collections.

## Stage 3: layout and geometry

The renderer consumes the same DB instance that the production parser populated. Use scoped SVG selections, Mermaid theme variables, and the live viewport helper signature. Measure text before final shape sizing. Both rendering looks must preserve semantic nodes and identifiers.

The browser manifest identifies the built Mermaid module, fixture sources, expected element counts, and selectors. Nodes carry stable `data-node-id` values; edge paths carry `data-source` and `data-target`. These identifiers are validation metadata, not a replacement for accessible content.

The geometry sampler obtains SVG bounds and transformation matrices and puts shapes, text, and edge endpoints into a common coordinate space. RBush performs candidate-pair lookup. Polygon containment and intersection checks refine candidate results, avoiding the claim that overlap of axis-aligned boxes alone proves shape overlap. Diagnostics contain coordinates and distances suitable for the next repair request. Unsupported or approximate shape representations remain explicit in the report.

Configuration changes go to `packages/mermaid/src/schemas/config.schema.yaml`; regenerate `packages/mermaid/src/config.type.ts` with the package command. New syntax documentation goes to `packages/mermaid/src/docs/syntax/`.

## Stage 4: quality, security, and bundle evidence

The quality runner checks all eight combinations of two looks and four themes, including geometry, colour contrast, SVG accessibility, and axe-core results. Separate hostile inputs exercise `strict` and `loose` security policies. Do not infer a universal safety guarantee from a finite attack suite.

The pinned Mermaid release build uses esbuild. `capture-mermaid-bundle.ts` reuses the repository's actual build helpers, requests a metafile, hashes build inputs/options and emitted files, and records the module graph. `bundle-core.ts` compares the baseline and candidate eager import closures and verifies that the diagram implementation remains asynchronously loaded. Measuring only the detector source length would miss eager transitive dependencies.

## Persistent state and recovery

Every diagram track contains `index.md`, `spec.md`, `plan.md`, `metadata.json`, `context-slice.json`, and `gate-report.json`. Attempt reports preserve diagnostics. A repository lock prevents concurrent controller runs. SHA preconditions prevent overwriting a file that changed after the worker read it.

Only a fully verified phase is eligible for a phase commit. After all phases pass, the controller refreshes AST context, updates the registry, and archives the track under `conductor/tracks/archive/`. A failed phase records a blocker and leaves evidence available for diagnosis and an explicitly scoped continuation. Publishing and upstream merging are separate operations.
