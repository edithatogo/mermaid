# Diagram adapter and manifest

## Purpose

The grammar adapter supplies a typed bridge to the real production parser and database. Independent generated models supply expected snapshots. The browser manifest identifies actual production renderings, explicit semantic shapes and immutable build evidence. These surfaces make diagram-specific syntax testable without teaching the harness one universal grammar.

## Grammar adapter

Export one default `GrammarAdapter` from the new diagram's `validation/adapter.ts`. Import the interface from the harness's `scripts/lib/grammar-contracts.ts`. Implement every member:

| Member                | Required behavior                                                                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tokens`              | Ordered production Chevrotain vocabulary.                                                                                                                  |
| `createLexer()`       | Fresh production lexer with validation enabled.                                                                                                            |
| `createParser()`      | Fresh production parser whose constructor performs self-analysis once.                                                                                     |
| `createDb()`          | Fresh instance exposing `clear()` and a complete plain-JSON `snapshot()`.                                                                                  |
| `parse(source, db)`   | Invoke production parsing against that exact database. Reject with structured line and column when invalid.                                                |
| `validCases`          | A fast-check arbitrary generating source and an independent expected snapshot from the same model. Never compute the expected value by parsing the source. |
| `serialize(snapshot)` | Canonical grammar serialization for round-trip checks.                                                                                                     |
| `invalidInputs`       | At least one lexical error and one syntactic error.                                                                                                        |
| `isolationCases`      | At least two different valid cases with different data and metadata.                                                                                       |
| `coverageCases`       | Cases named `unicode`, `emoji`, `escaped-quotes`, `crlf`, `comments`, `accTitle` and `accDescr`, each with an independent expected snapshot.               |

Keep snapshots finite, acyclic and plain JSON. Convert maps/sets into stable arrays; do not serialize shared object references. Do not admit objects with custom prototypes. Preserve keys such as `__proto__` only as inert JSON data; never apply them through prototype-changing setters or merge operations. The harness canonicalizes plain object keys through null-prototype records.

The checked-in `tests/fixtures/grammar/adapter.ts` is a complete runnable example and independent harness fixture. It is not a template for a production Mermaid parser: it deliberately avoids importing Mermaid and therefore cannot qualify a generated Mermaid plugin.

## Manifest

The manifest lives inside the generated diagram directory. All referenced paths are relative to the Mermaid repository root. The orchestrator fixes browser module and bundle paths after each candidate build. This is a concrete format example for a diagram named `assurancegrid`:

```json
{
  "schemaVersion": 1,
  "diagramId": "assurancegrid",
  "grammar": {
    "adapter": "packages/mermaid/src/diagrams/assurancegrid/validation/adapter.ts",
    "cases": 1000,
    "maxParseMs": 15,
    "timeoutMs": 60000
  },
  "browser": {
    "module": "packages/mermaid/dist/mermaid.esm.min.mjs",
    "fixtures": [
      {
        "id": "ordinary",
        "source": "assurancegrid\naccTitle: Assurance\naccDescr: A two-cell grid\nrow Evidence: Complete, Pending",
        "minNodes": 2,
        "minLabels": 2
      },
      {
        "id": "long-label",
        "source": "assurancegrid\naccTitle: Evidence review\naccDescr: Long labels fit\nrow Documentation: The complete acceptance evidence has been reviewed",
        "minNodes": 1,
        "minLabels": 1
      },
      {
        "id": "unicode",
        "source": "assurancegrid\naccTitle: Résumé\naccDescr: Unicode labels\nrow Review: Δ evidence, ✅ verified",
        "minNodes": 2,
        "minLabels": 2
      }
    ],
    "geometry": {
      "nodeSelector": ".node",
      "labelSelector": "text",
      "shapeSelector": "[data-geometry-shape]",
      "edgeSelector": "path[data-source][data-target]",
      "idAttribute": "data-node-id",
      "sourceAttribute": "data-source",
      "targetAttribute": "data-target"
    },
    "securityInputs": [
      "assurancegrid\nrow Review: <img src=x onerror=alert(1)>",
      "assurancegrid\nrow Review: javascript:alert(1)",
      "assurancegrid\nrow Review: __proto__"
    ]
  }
}
```

This example defines an illustrative syntax. A new diagram's actual parser, docs and fixture sources must agree on its accepted syntax; the example is not a claim that assurancegrid exists in upstream Mermaid.

## Geometry and rendering

Use stable ids on visible semantic nodes and explicit source/target ids on visible edge paths. `shapeSelector` must identify the actual enclosing filled shape, not an invisible larger box created to pass the test. Declare positive `minEdges` for fixtures intended to exercise connections. Use actual parent/child nesting for containment exclusions. Geometry code uses R-tree candidate selection followed by polygon checks; its report identifies unsupported SVG constructs rather than ignoring them.

Render long labels, narrow and wide layouts, Unicode and meaningful source/target combinations. Wait for fonts. Use actual theme fills and text colors. Rough outlines can decorate the same semantic closed filled shape used by classic rendering; open decorative strokes must not masquerade as filled containers.

Composite semantic glyphs opt in with `data-geometry="composite"` on their
existing node container. Their sample has an empty legacy `polygon` and typed
`parts` containing the real fill polygons and solid round stroke centerlines,
their screen-space widths, paint, bounds and finite approximation envelopes.
The aggregate bounding box never supplies containment, contrast or endpoint
geometry. Invisible layout rectangles are omitted only because they have no
paint; they cannot become edge anchors. Ordinary single-filled-shape nodes
retain the existing defaults and checks.

For an external actor label, set `data-label-placement="external"` on the
actual selected visible text while keeping its enclosing composite node.
External labels still undergo viewport, painted-node, painted-background,
label-overlap and contrast checks. Internal composite labels must fit one
actual filled part. Collision checks use actual painted parts, including
stroke width, and preserve genuine DOM hierarchy containment.

Plain HTML labels require explicit `labelSelector` inclusion, such as
`text, [data-audit-html-label]`. Live DOM ranges establish text bounds; measured
solid rectangular backgrounds establish both visible paint and contrast.
Unsupported paint, transforms or clipping fail closed. All visible SVG and
foreignObject text must be selected and owned. The complete rendering
restrictions and required production annotations are recorded in
`conductor/code_styleguides/d3-rough-renderer.md`.

Neither opt-in changes acceptance thresholds: endpoints remain within 2 px
of real geometry, text contrast remains 4.5:1 (3:1 for qualifying large text),
and all eight theme/look cells must be measured in the pinned real browser.
Unit SVGs test the harness contract; they are not production diagram acceptance.

For arrowed edges, `start`/`end` retain the actual path endpoints. Optional
`startMarker`/`endMarker` records contain the referenced marker identity, actual
screen-space painted parts and terminal point, finite approximation error,
orientation and marker units. Endpoint qualification uses the measured marker
point when present and combines its uncertainty with the node's. Native marker
pull-back remains unchanged. Markers derive from actual SVG geometry and
transforms, never from a diagram-specific offset table or proxy port.

The marker tests exercise native point, extension, circle and cross geometry,
start/end orientation, units, viewBox/reference/alignment transforms, actual
viewport clipping, live CSS path geometry, unsupported paint failures and the
unchanged two-pixel boundary in real Chromium. These remain harness tests;
the selected production diagram must still qualify every required browser cell.

Composite path fills with multiple or self-crossing contours use one typed
nonzero-winding region per actual paint operation. The region preserves holes,
filled lobes and one-time opacity; its empty legacy points never become a proxy
outline. The pinned-browser cubic adapter includes computed-path serialization
uncertainty and retains the existing error and capacity limits. See
[compound fill and cubic measurement](./winding-fill-geometry.md) for the proof,
endpoint certificates, explicit unsupported cases and execution-evidence rules.

## Build snapshots

`capture-mermaid-bundle.ts` uses the target repository's esbuild package and `getBuildConfig` implementation. It captures minified ESM output, byte counts, hashes, imports and module membership. Compare baseline and candidate with the same options, tool version and dependency lockfile. The gate counts the complete eager import closure; it also checks that the detector is eager and the diagram implementation is reachable only through an asynchronous branch.

A snapshot's hashes must match the actual files on disk. A source-file length, compressed-size estimate or missing baseline is insufficient. The default budget rejects growth of 500 bytes or more. Committed reports retain measurements; replaying the comparison also requires the captured artifact files.

Installed-production qualification prepares the manifest after both captures and before generating context or immutable task receipts. Run `scripts/prepare-captured-manifest.ts` with the same repository root, diagram name and runtime directory used for those captures. It reuses the controller's manifest binding logic; its preparation result does not grant diagram acceptance. The later capture, source freshness and task validators remain mandatory.

Keep this preparation in the independent installed-acceptance checkout. A pending synthesis request already freezes its manifest as a source precondition; preparing that checkout again would invalidate the outstanding request. Preserve the original request and response when correcting surrounding qualification infrastructure.

## Worker protocol

The complete request and response types are in `scripts/lib/worker.ts`. A worker receives only the designated stage context, specification, current allowed files with hashes and previous gate diagnostics. Return a `summary` and 1–40 full-file records containing `path`, `content` and `previousSha256`. Use JSON null only when a file does not already exist. The runner validates scope and file preconditions before writing anything. Never return shell commands, gate results or changed acceptance thresholds as file content.
