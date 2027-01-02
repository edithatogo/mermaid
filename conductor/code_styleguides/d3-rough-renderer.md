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

### Compound glyphs and external node text

A node such as a Usecase actor may consist of actual filled and stroked primitives
with a label outside the glyph. Mark its existing semantic node container
with `data-geometry="composite"`. The sampler measures every visible owned
primitive, including all supported path subpaths. Its aggregate bounds are
only a search index; an invisible layout rectangle, convex hull or enclosing
proxy is never a painted outline. Preserve the actor glyph.

Mark each externally positioned visible label with
`data-label-placement="external"`. It must remain inside its actual composite
node in the DOM. This changes only its containment rule: every label and any
painted HTML background must fit the measured SVG viewport, avoid all sibling
paint and other labels, and remain in exact-text, count and contrast checks.
External text cannot redefine a node's connection boundary. Attach edges to
actual glyph paint within the unchanged 2 px tolerance; a layout-rectangle
intersection does not qualify.

Composite strokes require solid computed colors, positive pixel widths, round
caps and joins, and a finite similarity transform. Path subpaths use absolute
moveto coordinates and bounded screen-space sampling error.

Multiple filled subpaths in one path use the bounded `nonzero` fill-region
adapter as a single paint operation. Preserve winding, holes, overlap and
cancellation; do not paint each contour as a separate polygon or apply opacity
more than once to the same path. Supported contour crossings are resolved
within the existing limits of 256 contours, 4096 total contour samples and
4096 segment intersections. Every admitted fill region must satisfy the
unchanged 0.1 px approximation envelope. An `evenodd` fill rule, excessive
geometry or a region that cannot be certified fails instead of being
simplified into a proxy.

Dashed paint, markers attached to composite node primitives, gradients, masks,
clipping, filters and unsupported transforms still fail instead of disappearing
from the measurements. Referenced edge markers use the separate bounded
visible-marker adapter below. The existing 2 px endpoint criterion and both
node and marker approximation envelopes remain unchanged.

If labels use `foreignObject`, explicitly include their actual plain HTML label
elements in `labelSelector`, for example `text, [data-audit-html-label]`. The
marker is a renderer annotation, not a second label or an invisible duplicate.
The sampler measures live DOM text ranges and solid rectangular CSS
backgrounds. Homogeneous text styling, positive axis-aligned SVG scaling and
unclipped plain HTML are supported. Unselected visible text, embedded imagery,
pseudo-element paint, unmeasured decoration or heterogeneous backgrounds block
acceptance. Native node ownership and explicit edge/title ownership remain
mandatory; selecting fewer labels is not a supported workaround.

### Visible marker endpoints

Keep the production renderer's normal marker pull-back. The edge sampler retains
the actual path start/end and separately measures referenced marker terminal
paint. Acceptance uses that visible tip with the same 2 px tolerance, adding
both node and marker approximation envelopes at the boundary. Moving the path
into a node or adding a fixed trim offset to measured evidence is not a valid
substitute.

The bounded marker adapter resolves the actual unique local marker, its computed
paint and path data, marker units, reference point, viewBox, aspect alignment,
orientation and edge screen transform. It measures clipped convex fills and
stroke rectangles/caps/joins, including the native point, extension, circle and
cross shapes. Circular paint carries a finite sampling envelope. The selected
tip is checked against the browser's actual fill/stroke hit-test API.

Default rectangular marker-viewport clipping and explicit visible overflow are
supported. External marker references, arbitrary clip paths/masks/filters,
gradient/pattern paint, gapped strokes, unsupported child transforms, curved
marker paths and unsupported terminal tangent commands fail closed. These are
measurement limits, not permission to remove native markers or change their
semantics. The implementation follows the coordinate and clipping rules in
[SVG 2 marker rendering](https://www.w3.org/TR/SVG2/painting.html#RenderingMarkers).

Supply accessible title and description content and the expected `graphics-document` role. Test actual rendered DOM with axe-core and the dedicated SVG checks. Verify hostile labels under both supported security policies without treating `loose` mode as permission to execute injected script.

Run all eight combinations of `classic`/`handDrawn` and `default`/`dark`/`forest`/`neutral`. Browser unavailability blocks acceptance; it never converts the matrix to a pass.
