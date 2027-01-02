# Carepath production rendering contract

## Scope and reuse

The 1 January 2027 continuation retains the production carepath grammar from
`1bf6d9851eb8b90faeec0e7c42e0c756839551c4`. Its supplied directed multigraph is
the concrete target for T02-09–12 and T03-09–10. The separately received NSGC
pedigree implementation uses Mermaid 13 and remains unchanged in rcagent.
Carepath is a project-defined graph language; it does not implement a clinical
pathway, BPMN or pedigree notation standard.

The rendering profile uses SVG text and rectangles, the existing Dagre graph
layout and Mermaid's existing D3/Rough.js helpers. It follows the
[WAI-ARIA Graphics Module 1.0](https://www.w3.org/TR/graphics-aria-1.0/) for
`graphics-document` semantics and SVG title/description, and the
[WCAG contrast-minimum criterion](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum)
for measured text contrast. The current automated axe WCAG 2.0/2.1 checks and
separate contrast checks are bounded evidence, not complete WCAG 2.2 conformance.

## Required production behaviour

- Preserve declaration order, supplied labels, self-loops, cycles, disconnected
  nodes and parallel edges. Use internal graph keys distinct from user IDs.
- Measure actual multiline/Unicode SVG text before sizing every enclosing box.
  Keep every visible label, including title and edge labels, in geometry checks.
- Use a visible rectangular fill and deterministic Rough.js decorative outlines
  for hand-drawn mode. Geometry checks measure actual filled shapes; invisible
  audit proxies and selector exclusions are not acceptance.
- Use theme-derived fills, borders and text. Preserve all eight classic/handDrawn
  and default/dark/forest/neutral cells with the existing contrast thresholds.
- Use exact source/target IDs on each semantic edge and keep endpoints within
  the unchanged 2-pixel perimeter tolerance. Label boxes are distinct from
  semantic graph nodes in independent count checks.
- Keep parsed diagram instances isolated through `Diagram.fromText`, including
  after another diagram is parsed or rendered. Keep legacy definitions unchanged.
- Preserve plain-text entity-like labels in the opted-in grammar, using SVG text
  nodes rather than HTML. Reuse the existing defensive security corpus and gates.
- Give an empty graph a finite viewBox; nonempty acceptance fixtures must still
  expose their expected nodes, labels and edges.

## Qualification and evidence

TDD covers real layout, definition and renderer source, plus actual Mermaid
lifecycle regressions. The hosted unit gate must also pass diagram fixture and
triage registration. Node-only grammar qualification stays in its dedicated
mandatory test/type project instead of JSDOM in-source discovery.

The release bundle baseline is captured before registering carepath, from the
preserved source. The candidate uses identical release-build settings, lock and
Node major version. Eager growth must remain strictly below 500 bytes; the
implementation must stay lazy. Retain original build files and failed attempts.

Actual Chromium geometry, all theme/look cells, accessibility and the existing
security gates run against the built production module. Local unavailable browser
execution is not a pass. The hosted receipt must identify the tested source and
every manifest-bound artifact. Provider-backed phase execution and its archive
remain separately evidenced by T04-07–09.
