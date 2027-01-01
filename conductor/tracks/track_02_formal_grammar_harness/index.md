# Track 02: grammar and state verification

Qualify actual Chevrotain parser adapters with independent semantic expectations, deterministic property tests, process supervision, and DB state isolation checks.

- [Specification](./spec.md)
- [Plan and commands](./plan.md)
- [Metadata](./metadata.json)
- [Carepath v0 grammar and implementation context](./carepath-v0.md)
- [T02 implementation evidence](../../acceptance/t02-20270101/README.md)
- [Adapter contract](../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-contracts.ts)
- [Regression tests](../../../skills/mermaid-diagram-synthesizer/tests/grammar.test.ts)

Status: production carepath lexer, CST parser, visitor, semantic builder and isolated DB are implemented. Independent production tests and grammar analysis are recorded; strict hosted fuzz and source-bound task qualification remain required. Rendering and provider execution remain separate T03/T04 work.
