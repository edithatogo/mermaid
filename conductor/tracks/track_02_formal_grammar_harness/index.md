# Track 02: grammar and state verification

Qualify actual Chevrotain parser adapters with independent semantic expectations, deterministic property tests, process supervision, and DB state isolation checks.

- [Specification](./spec.md)
- [Plan and commands](./plan.md)
- [Metadata](./metadata.json)
- [Carepath v0 grammar and implementation context](./carepath-v0.md)
- [T02 implementation evidence](../../acceptance/t02-20270101/README.md)
- [Qualified manual production checkpoint](../../acceptance/carepath-20270101/README.md)
- [Adapter contract](../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-contracts.ts)
- [Regression tests](../../../skills/mermaid-diagram-synthesizer/tests/grammar.test.ts)

Status: native run `53185496284` accepted all 12 installed Track 02 tasks at `031ca2280acb34db2d10986f07a89b50ec4dd523`. See the [current reconciled provider acceptance](../../acceptance/reconciliation-20270101/README.md).

Historical status: all twelve Track 02 tasks passed at source `842108e89f36bc0fdc6cc97d4660fff9fae9fd21` in hosted run `53166687532`. The production Carepath lexer, CST parser, visitor, semantic builder and isolated DB passed their independent tests and unchanged grammar, fuzz and isolation gates. The checkpoint retains 1,000 valid cases, 1,000 mutations and the strict 15 ms ceiling. Track 03 separately records rendering acceptance; provider execution remains T04 work. Earlier local fuzz failures remain in the dated implementation evidence.
