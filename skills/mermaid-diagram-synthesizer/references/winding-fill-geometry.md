# Compound fill and cubic measurement

This adapter measures the paint of existing composite nodes. It adds no renderer annotations and does not change the 2 px endpoint, 0.1 px approximation, 4096 sample, contrast, browser-matrix or production-acceptance gates. A saved production SVG replay qualifies measurement of those bytes; it does not replace a fresh candidate render or the complete browser matrix.

## One region is one paint operation

A compound or self-crossing SVG path is one `PaintedGeometryPart` with `kind: 'fill'`, `closed: true`, empty legacy `points` and a `region` containing its computed fill rule and every implicitly closed subpath contour. Color and effective opacity belong to the whole part. The supported rule is `nonzero`; `evenodd` is represented but explicitly rejected until separately qualified.

The signed winding function determines fill membership. Both positive and negative nonzero winding are filled. Zero winding is unfilled, including enclosed cancellation holes. Contours are not individually composited: one black path at alpha 0.5 over white remains one alpha 0.5 operation in its overlap; two separate alpha 0.5 paths remain two operations. Neither a bounding box nor a convex hull supplies paint.

Proper transverse segment intersections are split. A segment is a visible boundary only where its adjacent faces differ between zero and nonzero winding. Internal seams between two filled faces are excluded from endpoint geometry. Every source contour remains available for error and containment checks, including small holes and opposite-winding lobes.

## Certified cubic subdivision

The adaptive route applies only to computed absolute `M`, `L`, `C` and `Z` commands in the verified `chromium/159.0.8154.6` browser profile. The host obtains the browser type and full version from the actual Playwright browser instance. An absent or different profile retains the existing generic native sampler and its original capacity failures. Unsupported command families also retain that route. The existing restriction on relative compound moveto attributes is unchanged. CSS `d` is authoritative.

For each cubic, transform all four control points with the actual screen CTM. The cubic is inside their convex hull. The maximum distance of the two inner controls from the **finite endpoint segment** bounds the curve-to-segment distance, because distance to a convex set is convex. Continuous projection from the first endpoint to the last gives the reverse segment-to-curve bound. Using a finite segment, rather than an infinite line, also handles collinear reversing controls. De Casteljau subdivision preserves the cubic. A coincident-endpoint curve with nonzero controls is subdivided; it is never discarded as an empty chord.

Computed path serialization introduces uncertainty. The pinned Chromium source establishes that computed `d` is normalized to absolute commands and that each stored float is written with six significant digits. For a parsed component `v`, the conservative component error `1e-5 * max(1, abs(v))` covers rounding, decimal carry, signed exponent form and float subnormal values. Nonfinite coordinates fail closed. With maximum component allowance `u` and the CTM linear part `A`, `sqrt(2) * u * ||A||F` bounds both transformed coordinate uncertainties. Translation is included in the floating arithmetic allowance, which is `512 * Number.EPSILON * max(1, abs(e), abs(f), ||A||F * maxMagnitude)`.

The implementation allocates at most 0.025 px to the sum of serialization, arithmetic and leaf-chord deviation. This conservative internal allocation leaves room for endpoint witnesses; the external maximum remains 0.1 px. Exhausted precision allocation, subdivision depth 32 or 4096 points fails explicitly. No partial sample is accepted. No analytic ellipse is inferred from a path. Actual native `getPointAtLength` probes provide an independent runtime check of the declared bound.

The profile-specific source chain is pinned to Chromium commit `98a2592026af8d673b9fa83b626ac68bdf4ae78a` (tag `159.0.8154.6`):

- [`StylePath::ComputedCSSValue`](https://github.com/chromium/chromium/blob/98a2592026af8d673b9fa83b626ac68bdf4ae78a/third_party/blink/renderer/core/style/style_path.cc) uses the absolute-command transformation.
- [`SVGPathStringBuilder`](https://github.com/chromium/chromium/blob/98a2592026af8d673b9fa83b626ac68bdf4ae78a/third_party/blink/renderer/core/svg/svg_path_string_builder.cc) appends float values through `AppendNumber`.
- [`StringBuilder`](https://github.com/chromium/chromium/blob/98a2592026af8d673b9fa83b626ac68bdf4ae78a/third_party/blink/renderer/platform/wtf/text/string_builder.h) declares the six-digit default; its implementation and [`dtoa`](https://github.com/chromium/chromium/blob/98a2592026af8d673b9fa83b626ac68bdf4ae78a/third_party/blink/renderer/platform/wtf/dtoa.cc) bind the precision conversion.

A new browser profile requires a new source and runtime qualification; matching a few observed strings is insufficient.

## Whole-contour uncertainty

The curve-to-chord homotopy remains within the declared contour envelope. Therefore winding is unchanged at any point farther than that envelope from every original contour. This is the basis of the acceptance certificates, not an assumption that approximate intersections have exact topology.

A complete label polygon is contained only when every corner has nonzero winding and every polygon edge clears all source contours by more than the error bound. A contour entirely enclosed by the label polygon also prevents acceptance, so an internal hole cannot disappear from a corner-only check. Partial or uncertain background coverage produces an unsupported-contrast diagnostic. A label wholly inside a hole is measured against the actual underlying background and fails internal-label containment.

Collision checks combine the sampled visible region with the full source-contour uncertainty neighborhood. Narrow features within that neighborhood cannot silently vanish from an overlap decision. This can conservatively reject a close arrangement; it cannot turn an internal seam into painted boundary.

For a projected approximate endpoint, opposite-side witness points are placed at distance `2 * approximationErrorPx + 4 * EPSILON`. Each must clear every source contour by more than the error bound, and their zero/nonzero fill states must differ. The connecting segment then crosses an actual boundary. The witness distance is included in the unchanged 2 px gate. If no candidate has a certificate, the endpoint receives an explicit uncertainty failure. Real stroke geometry and measured marker tips retain their existing rules. Compound marker paint remains unsupported.

## Explicit unsupported cases

The region audit bounds total contour points at 4096, contours at 256 and proper intersections at 4096. It rejects coincident or reversing edges, unresolved non-adjacent endpoint contacts, ambiguous multiple intersections, zero or numerically unresolved short segments, unresolved face classification, unsupported fill rules and canceled contours whose bounds cannot be certified as painted bounds. A fresh region cache belongs to one synchronous audit.

A zero-area sampled contour is routed through region validation rather than accepted as a polygon from its nonzero bounds. The same rule applies when computed-number rounding hides a real thin fill. All source contours and their error envelope remain present, and the case fails closed. It is not silently dropped. The regression controls include an actual unpainted diagonal cubic and a thin cubic that native `isPointInFill` confirms is painted despite serialized collinearity.

Computed serialization may also collapse an entire contour to one point or a reconstructed native path to zero length. Neither result proves absence of native fill or round-stroke paint. Uncertified cases produce explicit unsupported diagnostics even when another primitive remains measurable. The browser regressions retain independent native fill and off-center round-stroke witnesses for both sampling routes, including real curves that Chromium serializes to coincident coordinates.

The verified Chromium profile can additionally certify the exact open `M+C` point subpath emitted by Rough.js. This admission is stroke-only, under the existing solid, round-cap, round-join, positive-width and similarity-transform restrictions. It requires all authored cubic coordinates to coincide, native zero length, a finite native center, matching authored/computed subpath structure and index, and center agreement within the unchanged computed-coordinate error allocation. It preserves the full circle painted by a zero-length round stroke, using the existing stroke capsule with two coincident endpoints. See [SVG 2 stroke caps](https://www.w3.org/TR/SVG/painting.html#LineCaps).

The authored path is authoritative only in the controlled document after conservative provenance checks: no inline `d` or `all`; no Web animations or SVG animation/set elements; and no `d` or `all` declaration in any inspected document, adopted, imported or nested stylesheet rule. Pending, unreadable or uninspectable stylesheets/rules reject this certificate. The implementation does not infer the winning selector or silently substitute presentation attributes for CSS. Other command forms, fill paint and serialization-collapsed real curves retain their prior failures. The 0.025 px internal allocation, 0.1 px outer bound, point limits and all acceptance thresholds remain unchanged.

Unsupported clipping, masks, filters, gradients, group compositing, transforms and stroke semantics retain their existing rejection paths. No visible label or node is removed to obtain a pass.

## Verification and evidence

Contract tests include holes, enclosed-hole label coverage, both signs of winding, one versus two translucent paint operations, true outer and hole boundaries, internal-seam rejection, 1.9/2.1 px endpoints, thin uncertifiable boundaries, affine and CSS path changes, reversing and coincident-endpoint cubics, signed/exponent/subnormal numbers, precision exhaustion, unsupported rules and degeneracies, and an actual curve that exceeds the unchanged 4096-point capacity. Synthetic SVGs qualify the harness only.

For execution evidence, freeze the complete executed source, tests and input hashes before the command, run that snapshot, retain failed attempts and compare post-run hashes. Reconstructed source is useful for diagnosis but must be identified as reconstructed; it is not proof of bytes executed earlier. A changed test oracle requires independent review of both its old and new assumptions. Actual production replays preserve genuine rendering defects until a new native render demonstrates their correction.
