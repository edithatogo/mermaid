# AG-01 / AG-02 independent recheck

**Both findings are closed for the frozen sampler SHA-256 `9f3e68a90747d3db4d6f9f48edc0390c0bcb53a23cb3efad0403bd52e2de6479`. Production acceptance remains false.**

The source and supporting evidence match remediation receipt `3210edf4f004e12f5574260a40a79a44070f2659e11500f01d4599d4cb03f5e9`. The earlier review, RED probe outputs and all prior hashed artifacts remain unchanged.

## Decisive independent checks

| Case                            | Observed result                                                            |
| ------------------------------- | -------------------------------------------------------------------------- |
| Unchanged control               | No geometry or contrast failure; 21:1 contrast                             |
| CSS d moves actor 100 px        | Sample now moves 100 px; NODE_OVERLAP and EDGE_ENDPOINT_DRIFT are reported |
| White descendant tspan on white | Actual white fill is measured; TEXT_CONTRAST reports 1:1                   |

The independent targeted composite suite passed **42/42 cases, zero skipped**, with pinned Chromium **159.0.8154.6**. Only the output destination changed when replaying the original independent probes. The exact execution inputs, source hashes, commands and artifact hashes are in `geometry-remediation-recheck.json`.

The effective-path reader now measures CSS path geometry. SVG text sampling uses actual homogeneous descendant styles and rejects unsupported, hidden or heterogeneous text explicitly. Ownership, literal text, actual glyph paint and the 2 px / 4.5:1 / 3:1 thresholds remain intact. The CLI fixture change only supplies the newly used text-walker/style APIs.

This bounded recheck does not qualify production Usecase rendering or the provider layout proposal. Those remain subject to their separate native, browser and quality gates.
