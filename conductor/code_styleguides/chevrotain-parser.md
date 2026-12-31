# Chevrotain parser conventions

## Local files and responsibilities

Keep tokens, lexer construction, grammar recognition, CST visitor, model builder, and Mermaid parser wrapper under the new diagram's `parser/` directory. Keep the typed semantic model and DB beside that directory. Do not add a JISON grammar or edit the external Langium package for a new diagram.

Order exact and multi-character tokens before broad identifiers where lexical precedence requires it. Use Chevrotain's keyword/identifier facilities deliberately; token order alone does not establish correct lexical behaviour. Declare whitespace, newline, and `%%` comment handling explicitly. Preserve newline tokens when syntax or source positions need them instead of indiscriminately skipping whitespace.

## Parser construction

Register grammar rules on a `CstParser`, then call `performSelfAnalysis()` exactly once during construction. Never use skipped lexer/parser validations, ignored ambiguities, or unconditional fallback alternatives to silence an analysis failure. Resolve common-prefix ambiguity by factoring or explicitly justified lookahead. Keep grammar recognition free of SVG, D3, layout, global DB mutation, and network access.

Use a fresh parser instance when an independent parse context is required. Do not share a mutable parser input buffer across asynchronously interleaved instances.

## Model construction and wrapper

Build the typed model from the CST through the visitor and model builder. Bind that model construction to the same DB instance used by its `DiagramDefinition`. Route the production entry point through the actual `runChevrotainParse` helper. Its live contract returns `void` and calls the supplied visitor.

Import the helper from its actual relative common-parser module and call that imported binding. Named import aliases and namespace imports are supported; a local function or parameter with the same spelling does not satisfy the AST check. Export `diagram` with an explicit `DiagramDefinition` annotation imported from the live diagram API, while keeping its factory's parser/DB binding coherent.

The pinned helper's lexer error is a message containing line/column text. Parser failures can require enrichment from parser error tokens. The wrapper must expose reliable source positions for both paths, including EOF and inserted tokens whose offsets may be unknown. Do not treat a message with fabricated coordinates as structured position evidence.

## Validation

The harness adapter imports the production parser and DB; it must not implement its own replacement parser. Generate valid source together with independent expected models. Include Unicode, emoji, escaped quotes, CRLF, comments, accessible title, and accessible description cases. Include lexical and syntactic negative inputs. Serialize the model and check parse/serialize round trips.

A token mutation is not necessarily invalid syntax. Accept a valid mutated parse; require a located structured error when rejected. Enforce the fixed case and time budgets without silently filtering difficult cases. Preserve replay seeds and shrinking information in diagnostics.

Use Chevrotain analysis and the fuzzer as bounded evidence. Do not describe their success as a universal proof of the language's correctness.
