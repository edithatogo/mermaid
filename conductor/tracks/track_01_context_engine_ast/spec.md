# Track 01 specification

## Scope

Install a pinned Conductor submodule without replacing existing project instructions. Because the inspected upstream provides agent skills rather than a legacy Gemini extension descriptor, generate a separate compatibility bridge with six commands and a relative project-local link. Global CLI registration is optional and explicit.

Implement `extract-ast-contracts.ts`, `route-exemplar.ts`, and `lint-diagram-ast.ts`. Extract actual diagram/parser/DB/configuration/viewport contracts and identify the derived nature of the theme type. Record source hashes, source revision, root and package dependency declarations, both package-manifest hashes, and lockfile hash. Keep shared accessibility helper state visible in the context.

Map the four declared topologies to their live exemplars. Require an explicit classification when deterministic rules are ambiguous. Before producing a track slice, independently reject missing or duplicate contract declarations, changed source or manifests, changed or unrecorded lockfile provenance, unsafe source symlinks, and Git revisions that are not ancestors of the checkout. Supply grammar, layout, and quality slices without copying unrelated repository content.

Reject new JISON sources, module-level mutable DB bindings/collections, shared static DB state, hardcoded colour literals, and direct or aliased global DOM queries in renderers. State the structural scope of these checks.

Require each production `.chevrotain.ts` wrapper to import and call the actual common helper binding; a locally shadowed identifier does not qualify. When a diagram-definition file exists, require its exported `diagram` to carry an explicit type from the real `DiagramDefinition` contract. Repository type checks and runtime tests remain authoritative for implementation correctness.

## Acceptance

Bootstrap is idempotent against a real upstream submodule and preserves existing instructions. The installer and bootstrap must fail before mutation when the target is an unversioned or unrelated repository. The installed doctor must verify pinned Mermaid commit ancestry and a clean Conductor submodule before reporting readiness. Generated JSON and TOML parse. Source extraction succeeds against the pinned Mermaid tree. Tests include stale hashes, altered package manifests and lockfiles, all topology families, shared mutable state, shallow-freeze bypasses, DOM aliases, hardcoded colours, and legacy grammar files. A real newly generated diagram still requires the later tracks' gates.

## Non-goals

Do not replace Mermaid's build system, rewrite existing diagram parsers, register extensions globally by merely creating a symlink, or describe static anti-pattern checks as a sound whole-program proof.

## Independent continuation evidence (19 November 2026)

The dependency-free `scripts/lib/contract-integrity.ts` validator now guards context
admission as well as the existing source-hash comparison. Nine Node built-in
regressions passed locally, including one reproduced and repaired omission of an
unrecorded lockfile when package-manager metadata is absent. Node tests also run
in the overlay and installed CI paths before broader browser and integration gates.
The separate `context.test.ts` integration cases were authored but could not run
here because the full Mermaid worktree and Vitest dependencies are unavailable.
No installed T01-04 to T01-08 receipt is promoted on this evidence alone.
