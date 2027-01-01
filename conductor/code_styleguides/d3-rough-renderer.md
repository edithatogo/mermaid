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

Text outside node fills needs an explicit background contract. Use the theme's
background on the actual SVG canvas when that is the intended pairing for edge
labels and titles; do not assume the embedding page supplies a matching colour.

## Geometry and accessibility evidence

Use stable `.node` containers, `data-node-id`, and edge `data-source`/`data-target` attributes, or explicitly configure equivalent selectors in the browser manifest. Include sufficient fixture counts that an empty render fails.

Keep every visible text label in the audit. Node text belongs inside its actual
node container. Mark edge text with `data-label-owner="edge"` and
`data-label-owner-id` equal to the actual sampled edge identifier. Mark the
visible diagram title with `data-label-owner="title"` and its SVG root's ID.
Put these attributes on the visible text element; they must not contradict a
surrounding node container. Missing, ambiguous or unknown owners fail.

Edge text and titles must fit the measured SVG viewport and must not overlap
node shapes. They remain in the complete label-count, label-overlap and contrast
checks. The viewport must reflect the actual scaling, alignment and clipping,
including `preserveAspectRatio`; a diagram's declared viewBox alone does not
establish that its text is visible. Do not introduce proxy containers or omit
these labels from selectors to obtain a passing audit.

Audits must compare transformed polygons where supported, not infer arbitrary shape containment from axis-aligned bounds alone. Report approximate or unsupported geometry honestly. Edge endpoints must lie within 2 px of referenced shape perimeters. Intentional hierarchy containment is distinct from unintended sibling overlap.

Supply accessible title and description content and the expected `graphics-document` role. Test actual rendered DOM with axe-core and the dedicated SVG checks. Verify hostile labels under both supported security policies without treating `loose` mode as permission to execute injected script.

Run all eight combinations of `classic`/`handDrawn` and `default`/`dark`/`forest`/`neutral`. Browser unavailability blocks acceptance; it never converts the matrix to a pass.
