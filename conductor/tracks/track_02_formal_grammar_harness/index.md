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

Current status: installed Track 02 tasks are qualified at `c10f6514762ce7debdadac62f5f8052945245b85` in native run `53319876297`. Qualified native checkpoint only; this later record commit, protected Mermaid receiving and the rcagent gitlink require separate current checks.

[Source-bound acceptance evidence](../../acceptance/usecase-receiving-20270102/canonical-closeout-20270103/README.md)

Historical pre-closeout status: T02-09–12 require fresh qualification against the existing production Usecase implementation. Earlier infrastructure and Carepath evidence are preserved; this receiving candidate is not yet accepted.

Historical Carepath status: native run `53233919341` accepted all 12 installed Track 02 tasks at `11c7e48ecb8a6888e2685cc33a0e6db92f089cb7`. See the [quality5 provider acceptance](../../acceptance/quality5-20270102/README.md). Completed-checkpoint replay 53237700558, Mermaid PR #6 and protected rcagent PR #383 subsequently received that historical source.

Historical status: all twelve Track 02 tasks passed at source `842108e89f36bc0fdc6cc97d4660fff9fae9fd21` in hosted run `53166687532`. The production Carepath lexer, CST parser, visitor, semantic builder and isolated DB passed their independent tests and unchanged grammar, fuzz and isolation gates. The checkpoint retains 1,000 valid cases, 1,000 mutations and the strict 15 ms ceiling. Track 03 separately records rendering acceptance; provider execution remains T04 work. Earlier local fuzz failures remain in the dated implementation evidence.
