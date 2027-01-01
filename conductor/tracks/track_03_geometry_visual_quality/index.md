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

Status: native run `53185496284` accepted all 10 installed Track 03 tasks at `031ca2280acb34db2d10986f07a89b50ec4dd523`. See the [current reconciled provider acceptance](../../acceptance/reconciliation-20270101/README.md).

Historical status: all ten Track 03 tasks passed at source `842108e89f36bc0fdc6cc97d4660fff9fae9fd21` in hosted run `53166687532`. The real Carepath renderer and native registration passed source-bound qualification, including all four actual Chromium geometry fixtures, all 32 fixture/look/theme cells with no diagnostics or violations, and a 489-byte eager bundle increase against the unchanged strict 500-byte limit. The checkpoint retains earlier failures and distinguishes this manual rendering acceptance from provider-driven acceptance and later rcagent receiving.
