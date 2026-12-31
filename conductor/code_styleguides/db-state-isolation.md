# DB state ownership and isolation

## Ownership

Represent every mutable node, edge, collection, title, description, counter, and parser-associated value inside a class instance or factory closure. Do not use module-level `let` or `var` for DB state. A `const` binding around an array, object, Map, Set, or instance is still mutable shared state. A shallow `Object.freeze` around nested mutable collections is insufficient. Do not hide shared collections in static class fields.

Export the DB class or factory. Construct the DB and its bound parser in a `createDiagramDefinition` factory so the production definition owns a coherent instance. Avoid exporting a shared DB singleton from the DB module merely to satisfy existing exemplar imports.

## Accessibility compatibility

Expose `setAccTitle`, `getAccTitle`, `setAccDescription`, `getAccDescription`, `setDiagramTitle`, and `getDiagramTitle` with the live `DiagramDB` signatures. Include accessibility strings in the public validation snapshot.

The pinned common helper is `packages/mermaid/src/diagrams/common/commonDb.ts`. Its metadata is module-scoped. Direct assignments such as a class field that aliases its getter would share state across all instances. Preserve compatible sanitization behaviour while retaining each instance's own stored strings. Do not claim that importing the helper makes isolation true.

## Clearing and snapshots

`clear()` resets every mutable collection and all metadata to the exact empty state. It is safe to call repeatedly. Clearing one DB must not alter another DB's snapshot, whether parsing is sequential or asynchronously interleaved.

Return a plain JSON snapshot that covers the full observable semantic state. Convert maps and sets into deterministic JSON structures. Do not serialize functions, undefined, nonfinite numbers, hidden mutable objects, or special prototype-bearing objects. Preserve prototype-like input keys as data without mutating `Object.prototype`.

## Required checks

Test at least two independent semantic cases with different metadata. Verify fresh state, parse A, clear A, reuse A, parse B in another instance, clear B, and inspect A again. Interleave async parses with `Promise.all` in one isolate. This tests possible async interference; it is not concurrent execution of synchronous JavaScript.

A parser adapter that ignores the supplied DB and writes to a global singleton must fail. A snapshot that excludes shared metadata does not satisfy the requirement. Keep negative regression fixtures for module-level titles and incomplete clear behaviour.
