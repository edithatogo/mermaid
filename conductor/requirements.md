# Requirements and acceptance criteria

Requirements apply to every generated diagram. Infrastructure tests establish that the harness detects the fixture failures they exercise; they do not automatically satisfy the requirements for future diagrams.

## Functional requirements

| ID   | Requirement                                                                                                                                                               | Acceptance evidence                                                                                 |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| FR-1 | Encapsulate the seven diagram responsibilities in one local diagram directory and export a typed `DiagramDefinition`.                                                     | Required-file check, TypeScript check, production-importing adapter, and detector integration test. |
| FR-2 | Use Chevrotain and the live `diagrams/common/parser/runChevrotainParse.ts` helper. Do not create `.jison` files or change external Langium grammars.                      | AST lint, constructor self-analysis, independent semantic cases, and repository tests.              |
| FR-3 | Own nodes, edges, collections, titles, descriptions, and parser binding inside each DB/diagram instance. `clear()` returns the entire public snapshot to its empty state. | Fresh-instance, sequential-reuse, cross-instance, clear, and asynchronous-interleaving checks.      |
| FR-4 | Obtain all diagram colours from Mermaid theme variables. Do not introduce hex, RGB, HSL, or named colour constants in diagram styles or renderer attributes.              | AST lint plus computed-colour checks across four themes.                                            |
| FR-5 | Render `classic` using scoped SVG/D3 operations and `handDrawn` using Rough.js; measure labels before enclosing shapes; finish with `setupViewPortForSVG`.                | Both looks render nonempty expected content; geometry and quality gates pass.                       |
| FR-6 | Create Conductor track artifacts automatically and maintain their state, diagnostics, and verified phase commits.                                                         | Controller tests and an actual end-to-end track receipt.                                            |
| FR-7 | Preserve existing diagram behaviour, configuration, project instructions, and unrelated files.                                                                            | Scoped write preconditions, repository checks, and review of the resulting diff.                    |

### Required clarification for FR-3

The pinned `packages/mermaid/src/diagrams/common/commonDb.ts` stores accessibility and diagram titles in module-level strings. Copying its getter/setter functions onto a class does not make that storage instance-scoped. Generated DBs must provide the same accessibility methods while keeping their stored values local. Reuse compatible sanitization behaviour without treating the singleton as instance storage. If upstream compatibility needs a bridge, its shared-state interaction must be synchronous and tested; direct singleton aliases cannot pass isolation.

Bind each production parser to the DB used by its `DiagramDefinition`. A test adapter that parses a different private model is not evidence for the production implementation.

## Verification requirements

| ID     | Requirement                  | Fixed rule                                                                                                                                                                                                                                               |
| ------ | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NFR-1  | Grammar and input resilience | No lexer shadowing or Chevrotain self-analysis error; do not suppress ambiguity checks. Run at least 1,000 generated valid inputs and 1,000 single-token mutations with reproducible seed.                                                               |
| NFR-1a | Semantic correctness         | Compare valid inputs to independently generated expected JSON models, and verify serialize/parse round trips. Mutated input may be valid; if rejected it must carry positive finite line/column positions.                                               |
| NFR-1b | Timing and termination       | Enforce the configured parse limit of at most 15 ms, preserving the strict comparison used by the harness. Run the grammar workload in a supervised process so synchronous nontermination can be killed. Record environment, seed, counts, and duration. |
| NFR-1c | Required input features      | Include independently expected Unicode, emoji, escaped quotes, CRLF, `%%` comments, `accTitle`, and `accDescr` cases, plus lexical and syntactic negative cases.                                                                                         |
| NFR-2  | Rendered geometry            | Report no unintended sibling overlaps or label escape; source and target edge endpoints must be within 2 px of their referenced shape perimeters. The `viewBox` must be finite and positive.                                                             |
| NFR-2a | Observable coverage          | Fixtures declare nonzero expected node/label counts and appropriate edge counts. Missing nodes, unsupported geometry, unknown endpoints, or absent SVG cannot produce a pass.                                                                            |
| NFR-2b | Look/theme matrix            | Render `classic` and `handDrawn` with `default`, `dark`, `forest`, and `neutral`. All eight cells must produce evidence for every fixture.                                                                                                               |
| NFR-2c | Accessibility and contrast   | Check accessible title, description, SVG role, axe-core findings, and computed text/background contrast. Apply 4.5:1 for normal text and 3:1 for qualifying large text.                                                                                  |
| NFR-3  | Security and lazy loading    | Exercise hostile source strings and prototype-like keys under `strict` and `loose`; detect execution, dangerous active markup, and pollution. The new definition must remain outside the transitive eager module closure.                                |
| NFR-3a | Bundle budget                | Compare actual baseline and candidate esbuild artifacts using equivalent build identity. Eager emitted JavaScript growth must be strictly less than 500 bytes. Missing or changed artifacts fail validation.                                             |
| NFR-4  | Repair bounds                | Permit no more than five synthesis/repair attempts per phase. Record exhausted or unavailable checks as blocked; do not weaken requirements to force a pass.                                                                                             |

## Meaning of a passing gate

Chevrotain analysis checks the configured grammar representation and lookahead constraints. Property tests sample a finite set of inputs. Browser audits inspect the supplied rendered cases and supported shape representations. Security tests exercise stated attacks. These are useful reproducible evidence, not proofs of universal grammar correctness, collision freedom for all future inputs, or complete XSS immunity.

Record approximation and unsupported geometry explicitly. A bounding box alone cannot prove containment within an arbitrary concave path. A missing browser runtime is a blocker, not an exemption from visual acceptance.
