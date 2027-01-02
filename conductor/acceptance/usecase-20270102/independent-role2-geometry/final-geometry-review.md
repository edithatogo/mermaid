# Independent geometry review — changes requested

Checkout HEAD (the reviewed source is the frozen working-tree overlay): `bfb0c59d8f3d566841357c5dddba847cae9493e5`. All nine reviewed file hashes match frozen receipt `2237d831dd21c11268abc4b286645631471ae3b6456147747bd1781762354ed7`. Parent reports publication as commit `09e3d4e6b59478dd1dd7607968cb14e4b4757bb7`; this reviewer binds to the verified file hashes and has not independently inspected that published Git object. This review does not approve production diagram acceptance.

## Independent verification

- Two targeted test files: **56 passed, zero failed, zero skipped**, real Chromium `159.0.8154.6`.
- Three independently authored live probes: unchanged control passes; two acceptance false passes reproduced.
- No source changes made by this reviewer. Exact source and evidence hashes are retained in `final-geometry-review.json`.

## Blocking findings

1. **AG-01 — High: composite CSS path geometry is ignored.** `browser-sampling.ts:425` reads the `d` attribute while Chromium paints the CSS override. Moving actual actor paint by 100 px leaves the sample at its original location, with no unsupported, geometry or contrast failure. Read effective path geometry or explicitly reject unsupported overrides; preserve all actual glyph paint and add a native browser regression.
2. **AG-02 — High: nested SVG text uses parent paint for contrast.** `browser-sampling.ts:1478–1547` reads parent `<text>` style. A white child `<tspan>` on white passes with a claimed 21:1 contrast ratio. This inherited gap affects real native nested SVG labels. Measure effective visible text runs or reject heterogeneous/hidden descendant styling explicitly; retain homogeneous tspans and all labels.

The exact reproductions are in `independent-live-probes.mts`, and Chromium observations plus diagnostics are in `independent-live-probes.json`. Geometry ownership, no-proxy parts, supported marker mapping and the unchanged 2 px/4.5:1/3:1 thresholds otherwise passed this bounded review. Both blockers require author repair, renewed exact-source evidence and independent closure before acceptance.
