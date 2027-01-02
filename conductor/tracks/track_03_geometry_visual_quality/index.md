# Track 03: SVG geometry and quality

Measure actual SVG content, accessibility, security cases, and eager bundle growth across the required look/theme matrix.

- [Specification](./spec.md)
- [Plan and commands](./plan.md)
- [Metadata](./metadata.json)
- [Carepath production integration](./carepath-production-20270101.md)
- [Qualified manual production checkpoint](../../acceptance/carepath-20270101/README.md)
- [Browser and bundle contract](../../../skills/mermaid-diagram-synthesizer/scripts/lib/browser-contracts.ts)
- [Geometry regression tests](../../../skills/mermaid-diagram-synthesizer/tests/geometry.test.ts)
- [Quality and build regression tests](../../../skills/mermaid-diagram-synthesizer/tests/quality.test.ts)

Current status: installed Track 03 tasks are qualified at `c10f6514762ce7debdadac62f5f8052945245b85` in native run `53319876297`. Qualified native checkpoint only; this later record commit, protected Mermaid receiving and the rcagent gitlink require separate current checks.

[Source-bound acceptance evidence](../../acceptance/usecase-receiving-20270102/canonical-closeout-20270103/README.md)

Historical pre-closeout status: T03-09–10 require fresh qualification against the existing production Usecase implementation. Earlier infrastructure and Carepath evidence are preserved; this receiving candidate is not yet accepted.

Historical Carepath status: native run `53233919341` accepted all 10 installed Track 03 tasks at `11c7e48ecb8a6888e2685cc33a0e6db92f089cb7`. See the [quality5 provider acceptance](../../acceptance/quality5-20270102/README.md). Completed-checkpoint replay 53237700558, Mermaid PR #6 and protected rcagent PR #383 subsequently received that historical source.

Historical status: all ten Track 03 tasks passed at source `842108e89f36bc0fdc6cc97d4660fff9fae9fd21` in hosted run `53166687532`. The real Carepath renderer and native registration passed source-bound qualification, including all four actual Chromium geometry fixtures, all 32 fixture/look/theme cells with no diagnostics or violations, and a 489-byte eager bundle increase against the unchanged strict 500-byte limit. The checkpoint retains earlier failures and distinguishes this manual rendering acceptance from provider-driven acceptance and later rcagent receiving.
