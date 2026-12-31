# D3 and Rough.js renderer conventions

## SVG ownership

Obtain the SVG and diagram container using the established scoped Mermaid rendering context. Do not use global `document.querySelector`, `querySelectorAll`, or aliases of those methods. Do not query another diagram's container by a broad selector.

Measure label bounds before fixing enclosing shape dimensions. Account for padding, text anchor, transforms, multiline labels, and font size. Keep all geometry in a clearly identified coordinate space. Set stable node identifiers and edge source/target identifiers so the geometry audit can associate each endpoint with its actual shape.

## Two looks

Render conventional geometry through SVG/D3 for `classic`. Use the existing Rough.js integration for `handDrawn`, preserving semantic node identity, layout, accessible names, and edge anchoring. Randomized visual strokes must not change the semantic model or conceal an unsupported geometry case. Use a stable rough seed when the surrounding API supports it.

Finish with the actual signature `setupViewPortForSVG(svg, padding, cssDiagram, useMaxWidth)`. Check for finite positive dimensions instead of treating an empty or NaN viewBox as a rendered diagram.

## Theme styles

Derive fills, text colours, borders, and line colours from the live theme-variable type. Prefer `primaryColor`, `primaryTextColor`, `primaryBorderColor`, `lineColor`, `secondaryColor`, and `tertiaryColor` where their semantics fit. Do not introduce raw hex/RGB/HSL or named colour constants in CSS or SVG attributes.

A theme-derived colour can still have insufficient contrast for a particular pairing. Verify computed text/background contrast in every required theme and look. Account for opacity and backgrounds; do not compare two source variable strings without evaluating their rendered colours.

## Geometry and accessibility evidence

Use stable `.node` containers, `data-node-id`, and edge `data-source`/`data-target` attributes, or explicitly configure equivalent selectors in the browser manifest. Include sufficient fixture counts that an empty render fails.

Audits must compare transformed polygons where supported, not infer arbitrary shape containment from axis-aligned bounds alone. Report approximate or unsupported geometry honestly. Edge endpoints must lie within 2 px of referenced shape perimeters. Intentional hierarchy containment is distinct from unintended sibling overlap.

Supply accessible title and description content and the expected `graphics-document` role. Test actual rendered DOM with axe-core and the dedicated SVG checks. Verify hostile labels under both supported security policies without treating `loose` mode as permission to execute injected script.

Run all eight combinations of `classic`/`handDrawn` and `default`/`dark`/`forest`/`neutral`. Browser unavailability blocks acceptance; it never converts the matrix to a pass.
