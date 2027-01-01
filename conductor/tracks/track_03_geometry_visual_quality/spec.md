# Track 03 specification

## Geometry

Implement `verify-svg-geometry.ts` using headless Chromium and the supplied built renderer module. Sample transformed SVG bounds, shape polygons, text, and path endpoints. Use RBush to locate candidate intersections and refine them using geometry checks. Reject clipped labels, unintended sibling collisions, unknown or distant endpoints, invalid viewBox values, and missing expected content. Report coordinates and distances suitable for repair.

The manifest supplies stable identifiers and selectors. It must contain nonempty fixtures and enough expected counts to reject empty renders. The sampler must identify unsupported and approximate geometry explicitly rather than treating it as proven exact geometry.

Visible text has explicit ownership. Node labels must remain inside their actual
node shapes. Edge labels refer to actual sampled edge identifiers; a visible
diagram title refers to its SVG root. Unmarked standalone text, missing owners,
ambiguous references and contradictory ownership fail. Edge labels and titles
must fit inside the transformed SVG viewport and must not overlap node shapes.
Every label remains in the label-count, label-overlap and contrast audits.
The renderer must identify genuine visible text and geometry; proxy shapes and
reduced label selectors are not valid substitutes for these relationships.

## Quality and security

Implement `verify-quality-matrix.ts` for all eight combinations of `classic`/`handDrawn` and `default`/`dark`/`forest`/`neutral`. Inspect actual text/background colours, opacity, accessibility title and description, SVG role, and axe-core results. Exercise hostile source inputs under `strict` and `loose`; detect script execution, dangerous markup and prototype mutation.

Tests should include ordinary content, long labels, and Unicode. Security payloads include executable image handlers, dangerous URL schemes, and prototype-like properties. Rejection of malformed hostile source is acceptable only when the renderer reports it reliably and does not leave executable injected content.

## Bundle evidence

Reuse the pinned repository's release esbuild configuration to capture baseline and candidate output bytes and module graphs. Validate build identity and output hashes. Require strictly less than 500 additional bytes in the eager JavaScript closure and an asynchronously loaded diagram implementation. A tiny detector that eagerly imports a large shared chunk must fail.

## Acceptance boundary

Unit-tested geometry arithmetic and a synthetic renderer establish only the cases they exercise. Acceptance of a real new diagram also requires the actual built Mermaid module, eight complete matrix cells, both security policies, and genuine baseline/candidate build artifacts. An unavailable browser is a blocker, never a pass or waived requirement.
