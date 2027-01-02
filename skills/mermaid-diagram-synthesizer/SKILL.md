---
name: mermaid-diagram-synthesizer
description: Create and qualify new diagram types in the Mermaid monorepo using Conductor context, Chevrotain parsing, instance-owned state, measured SVG geometry, theme and security checks, and lazy-bundle evidence. Use when asked to create a new Mermaid diagram type from a syntax sketch or natural-language description, resume a diagram implementation track, or verify a generated diagram.
---

# Mermaid diagram synthesizer

Implement new diagram types under `packages/mermaid/src/diagrams/` and keep their specifications, state and evidence in Conductor. Use this repository skill inside a Mermaid checkout containing the companion harness. Do not treat installation of this repository skill as installation in an agent's personal skill catalogue.

## Hydrate the project

Read `conductor/index.md`, `conductor/tech-stack.md`, `conductor/workflow.md`, `conductor/requirements.md`, all three `conductor/code_styleguides/` documents, and `conductor/ast-contracts.json` before generating diagram files. Regenerate the AST artifact if source hashes differ. Inspect Git status and existing track ownership before writing. Preserve unrelated changes.

Use `extract-ast-contracts.ts` to read live declarations, dependency declarations and lockfile hashes. The extracted `ThemeVariables` entry is inferred from the theme implementation when no named interface exists. Do not invent a nominal interface, command, source path or resolved dependency version.

Read [the adapter contract](./references/adapter-contract.md) when implementing the validation adapter. The TypeScript interfaces in `scripts/lib/grammar-contracts.ts` and `scripts/lib/browser-contracts.ts` are authoritative.

## Delegate bounded infrastructure tasks to smaller agents

For Conductor maintenance, read `conductor/tasks/README.md` and run the
`conductor/task-catalog.json` validator with `python3 scripts/conductor-task.py
--check`. Use `--next` to select one available task and read exactly its
`conductor/tasks/Txx-yy.md` page. Do not hand a coding agent an entire phase:
the page fixes scope, dependencies, allowed edits, test-first command, run
commands, success evidence and blocker reporting. Call `--verify Txx-yy`
after implementation, then reevaluate freshness before progressing. The
source-bound receipts are stricter than checkbox states and are not accepted
on fixture-only tests for production code.

Run `python3 scripts/conductor-doctor.py --mode installed` to distinguish a
properly installed pinned upstream submodule and Gemini bridge from a prepared
overlay. `scripts/acceptance-preflight.py --diagram <id>` separately checks
browser, provider and package prerequisites, without calling that readiness
proof of a diagram. Final acceptance requires
`python3 scripts/verify-production-acceptance.py --diagram <id>` and its
full source-bound evidence.

## Start or resume automatically

When asked to create a diagram, derive a safe diagram id and run the orchestrator without requiring `/conductor:newTrack` first. A complete command for a specific request is:

```bash
pnpm tsx skills/mermaid-diagram-synthesizer/scripts/orchestrate-diagram.ts \
  --name assurancegrid \
  --topology SequentialGrid \
  --spec 'Create assurancegrid diagrams with named columns, ordered rows, labelled cells, optional row groups, accessibility title and description, and classic and hand-drawn rendering.'
```

The runner creates a date-and-specification-hash track, records the specification, captures scoped contracts and a bundle baseline, and performs the remaining stages. Supply the exact original specification and `--resume` with the recorded track id to resume. Read the recorded blocker before retrying; five failed repair attempts never become an accepted phase.

For an already registered production diagram, use `--requalify-existing` on its
first invocation. This mode records the immutable pre-change source and explicitly
preserves the existing syntax, detector/configuration identity, semantics and
native tests. It is distinct from `--adopt-existing`, which admits only an
unregistered grammar. Do not remove registration merely to make adoption pass.
Resume uses the recorded mode and exact specification; modes cannot be switched.
In existing-production grammar work, changing the definition's factory binding
and adapting same-diagram native tests is atomic with removal of a singleton.
Renderer implementation and shared wiring remain outside that grammar scope.
Retain every assertion unless an independently reviewed contract change requires
otherwise. Do not move singleton state elsewhere to evade the isolation gate.

Some native diagrams own shape helpers in the shared rendering directory.
Declare those exact existing files in the production profile and task contract,
include their original source/preconditions in layout and quality requests, and
run their native tests. The Usecase profile owns its eight named shape/helper/test
files; it does not grant general access to shared rendering code. Grammar workers
cannot edit them. Measure visible glyphs and labels and repair their real owning
intersection logic; invisible layout rectangles cannot serve as painted geometry.

Browser audits must sample effective paint, including CSS-overridden path data,
marker geometry and every SVG or HTML text run's computed paint, font and
visibility. Element attributes and parent text styles cannot stand in for live
descendant paint. Unsupported forms must produce blocking diagnostics; skipped
text cannot count as coverage. Retain real-browser negative regressions when
correcting a measurement false pass.

An esbuild-only bootstrap permits deliberately failing factory tests to reach
the provider. Layout and quality must then execute the full native build before
the downstream package-type check. JavaScript bundle generation does not create
the declarations required by the public package. Both build and consumer-type
checks remain separately recorded mandatory gates.

Select a real existing production implementation and preserve its independent
documented examples. An illustrative specification or successful protocol
fixture is not production acceptance. Final admission binds the complete owning
diagram directory and the shared integration source to the accepted Git tree;
added, deleted, modified and later-committed source drift all invalidate admission.
Audit historical acceptance at its exact checkout instead of bypassing freshness.

If a later repository check requires a correction to an already archived quality
deliverable, use the same track and original specification with
`--resume <track-id> --reopen-quality '<specific failed check and required repair>'`.
This explicit operation requires a clean checkout, a valid completed archive and
remaining attempts within the original five-attempt quality budget. It preserves
the original metadata and capability bytes in the track history, removes the
current acceptance claim, and resumes the existing quality stage. All original
gate names, thresholds, phase history and failed attempts remain evidence. A
normal resume of a completed track does not reopen it. Hosted control records
use the corresponding `reopenQuality` reason with the exact previous completed
run and no response; subsequent provider delivery resumes the resulting pending
request without that flag.

Use a configured synthesis provider. The built-in provider uses `GEMINI_API_KEY` and `CONDUCTOR_MODEL`; an alternative worker uses `CONDUCTOR_WORKER_COMMAND`, a JSON array of an executable and arguments. The runner sends a typed request on stdin and accepts a typed JSON file proposal on stdout. Store credentials outside versioned files. Without a provider, record a blocker. Do not substitute a generic diagram template while claiming to have implemented the user's semantics.

## Execute four scoped stages

1. **Context.** Read live TypeScript and repository context. Classify the request as `DirectedGraph`, `ProportionalChart`, `SequentialGrid` or `NestedHierarchy`; route respectively to `usecase`, `pie`, `timeline` or `treemap`. Use an explicit topology when a description is ambiguous. Write `context-slice.json` and verify its source hashes. Capture the unchanged build before adding a detector.
2. **Grammar.** Supply only the grammar slice, parser/DB guides and adapter contract to the worker. Generate tokens, lexer, parser, visitor, model builder, Chevrotain wrapper, types, database, independent test models and validation adapter. Require actual `runChevrotainParse` use, constructor self-analysis, all seven syntax-coverage cases, at least 1,000 valid cases and 1,000 token mutations, and isolated state including titles/descriptions. Keep rendering context out of the grammar request.
3. **Layout.** Supply the topology exemplar, live renderer contracts, database/types and rendering guide. Generate styles, renderer, definition and detector, and make scoped orchestration/schema additions. Regenerate configuration types, run diagram tests and repository type checks, build the candidate and audit geometry. Record numerical corrections; do not claim a screenshot alone establishes collision freedom.
4. **Quality.** Supply the quality slice, current implementation and gate diagnostics. Run both looks against four themes, WCAG contrast, SVG accessibility, adversarial strict/loose rendering, prototype checks and the measured lazy-bundle comparison. Write syntax documentation under `packages/mermaid/src/docs/syntax/` and a changeset. Keep the public beta keyword, the existing docs beta registry and the canonical fenced beta warning consistent; the existing docs policy tests execute within the quality diagram-tests gate. Refresh context and archive only after all gates pass.

These are isolated request contexts, not a claim of OS-level air-gapping. The built-in API worker receives only the stage request and cannot run tools. A configured local worker runs with the caller's permissions. Generated code is executed by verification commands; use the project's normal development sandbox.

## Preserve state correctly

Implement a database class or factory with fresh maps, sets, arrays and accessibility strings per instance. Implement `clear()` to restore the complete initial snapshot. Bind the parser and renderer to the same instance through a diagram-definition factory. An exported singleton must not be the sole evidence for independence between definitions.

The inspected Mermaid `commonDb.ts` has shared metadata strings. Preserve its sanitization and public accessibility behavior without using its shared strings as per-instance storage. A bridge that temporarily uses those helpers must be synchronous, restore previous state and pass interleaving tests. Do not describe direct helper re-exports as isolated.

Wrap both lexer and parser failures with structured positive, source-bounded `line` and `column` fields. A well-formed error message alone does not satisfy the adapter's error contract. Do not call `performSelfAnalysis()` twice on one parser instance.

## Read evidence before advancing

Every gate emits JSON with `schemaVersion`, `gate`, `status`, timestamps, diagnostics and measurements. A command exit of zero is necessary but insufficient: the required reports must exist, match the gate, contain no failure diagnostics and cover the complete phase. Missing dependencies, missing selectors, missing baselines and browser launch failures are blockers.

The browser gates forward their existing declared `--seed` to Mermaid's
`handDrawnSeed`, including security renders, and retain it in reports even when
setup fails. The default remains `20261118`; browser seeds must be integers from
1 through 2147483647 because zero selects Rough.js randomness. Freeze seeds
before observing results and retain failures. A fixed seed qualifies its finite
rendering profile, not every possible hand-drawn contour. Verify physical
geometry on repeated renders; asynchronous node insertion can change SVG byte
order without changing that geometry. Retain both raw captures when comparing
them, and do not claim byte-identical SVG from a geometry comparison.

Geometry and quality-matrix gates save each observed SVG before sampling and
save the returned geometry sample before evaluating acceptance. Each invocation
uses a new directory under `conductor/.runtime/browser-evidence/`; reports bind
the input, SVG and sample with paths, byte counts and SHA-256 hashes. Sampling
failures retain the preceding SVG without inventing a sample. Keep these runtime
files in the existing acceptance artifact, including failed cells. A retained
synthetic page used by a unit test remains synthetic evidence.

When a browser gate times out without a final report, retain the failed native receipt and profile a bounded existing production cell before changing code. Separate rendering, sampling, font/frame waits and audit costs. A measured production bottleneck does not justify relaxing the gate or optimizing an unmeasured helper. Geometry caches belong to one render/attachment pass; preserve sampling density, fresh transforms and native paint tests, and invalidate changed geometry. Compare original and candidate contact outputs against unchanged retained SVGs, then execute the complete native gates.

Do not discard zero-length round-cap subpaths that contain a drawing command: a visible positive-width stroke paints a real disk. A computed point can also hide a real tiny curve through serialization loss. Use only the bounded static-attribute certificate in `references/winding-fill-geometry.md`, retaining the native witnesses, CSS/animation exclusions, existing tiny-curve failures and numerical limits. Synthetic regression SVGs qualify that adapter; they do not establish production diagram acceptance.

Update `[ ]` to `[~]` before work. Update to `[x]` only after the fixed verification sequence passes and the phase is committed. Keep failures `[!]` and record the latest diagnostics and retry count. Commit only scoped phase changes. Do not push, publish or merge as a side effect of a generation request.

Conductor's status, implementation, review and revert skills can read the standard index/spec/plan/metadata records. The bootstrap creates a local Gemini command bridge for current plugin packaging. Use the project workflow instead of older interactive phase-checkpoint defaults; this changes local workflow prompts, not tool permissions or platform controls.

## Run individual checks

```bash
pnpm tsx skills/mermaid-diagram-synthesizer/scripts/extract-ast-contracts.ts
pnpm tsx skills/mermaid-diagram-synthesizer/scripts/lint-diagram-ast.ts --name assurancegrid
pnpm tsx scripts/conductor-gate-runner.ts --name assurancegrid --phase grammar
pnpm tsx scripts/conductor-gate-runner.ts --name assurancegrid --phase all
```

The complete gate runner expects the diagram's `validation/manifest.json` and real baseline/candidate build artifacts. The browser gates require Chromium; `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` can select an installed compatible binary. Do not omit live browser acceptance because unit tests passed.

Verify the package-manager version from the repository's `packageManager` pin;
an unrelated global `pnpm` may ignore it. Use the pinned Corepack invocation or
an equivalent version-verified executable for child commands. A browser wrapper
on `PATH` does not establish an installed browser: retain its executable version
and a real launch through the shared browser helper. If the native download is
unavailable, an exact matching build from the vendor's official distribution may
be used through the existing executable-path setting. Preserve download failures,
source/version/hash evidence and the successful launch; do not relabel a different
browser version or a smoke test as complete browser qualification.

## Report the actual result

Report created files, source revision, phase commits, tested seeds/case counts and measured results. Separate fixture tests from qualification of a real diagram. Finite fuzzing and sampled geometry do not establish universal mathematical correctness. A 15 ms budget describes the observed test hardware and corpus. WCAG and axe checks do not establish every accessibility need. The `loose` security level permits features that `strict` disables; enforce and report the generated diagram's stated security policy rather than assuming the modes are equivalent.

If a gate remains blocked, retain the concrete implementation and evidence, mark the track accurately and name the dependency required to resume. Do not label an untested diagram production-ready.
