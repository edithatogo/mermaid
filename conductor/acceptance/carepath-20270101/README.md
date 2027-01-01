# Carepath manual production checkpoint — 1 January 2027

The manually implemented Carepath grammar, database, renderer and native Mermaid
registration passed the complete 36-task provider-independent installed profile
at source `842108e89f36bc0fdc6cc97d4660fff9fae9fd21`, tree
`5e1f7e24821240b720faaed4c1de2039df589994`. This completes the requested T02-09,
T02-10, T02-11 and T03-09 work, all twelve Track 02 tasks and all ten Track 03 tasks.

Carepath is a project-defined labelled directed multigraph for synthetic engineering
examples. It establishes no clinical interpretation or clinical pathway standard.
Its public beta header is `carepath-beta`; its canonical diagram ID is `carepath`.
The source supports cycles, self-loops, parallel edges, forward references,
Unicode/multiline plain labels, metadata and header-only input through the real
Mermaid lifecycle.

## Qualified source and hosted evidence

| Record               | Value                                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------------------------- |
| Source pull request  | [Mermaid PR 5](https://github.com/edithatogo/mermaid/pull/5)                                                   |
| Installed acceptance | [Run 53166687532](https://github.com/edithatogo/mermaid/actions/runs/53166687532), job `164639222275`, success |
| Upstream unit tests  | [Run 53166687410](https://github.com/edithatogo/mermaid/actions/runs/53166687410), success at the same source  |
| Lint                 | [Run 53166687520](https://github.com/edithatogo/mermaid/actions/runs/53166687520), success at the same source  |
| Original artifact    | ID `18412943425`, 4,383,834 bytes, 340 members                                                                 |
| Original ZIP SHA-256 | `70fe1f3134baa50d4d6a645b050a5a2acfdaf95fc0b4850e2e8b719ecd3cd416`                                             |

The [acceptance record](./acceptance.json) summarizes this profile.
[Artifact origin](./artifact-origin.json) maps all 58 selected files to their
original ZIP members, and the [member inventory](./archive-members-sha256.json)
records all 340 member hashes. The [source binding](./source-binding.json)
identifies the exact implementation bytes and reviewed source manifest. Full
original ZIPs and build chunks remain in the external production evidence bundle;
they are not duplicated in Git.

## Observed qualification

| Check                             | Retained result                                                              |
| --------------------------------- | ---------------------------------------------------------------------------- |
| Installed tasks                   | 36 of 36 pass, including all four requested implementation tasks             |
| Complete harness                  | 163 of 163 tests pass; zero failed, pending or todo cases                    |
| Production Carepath tests         | 294 of 294 tests pass; zero failed, pending or todo cases                    |
| Grammar analysis and DB isolation | Pass with no diagnostics                                                     |
| Deterministic fuzz                | Seed `20270101`; 1,000 valid cases and 1,000 mutations                       |
| Parse latency                     | Maximum observed 7.718088 ms; unchanged exclusive limit 15 ms                |
| Actual Chromium geometry          | Four fixtures pass with no diagnostics                                       |
| Quality matrix                    | All 32 cells pass: four fixtures × two looks × four themes                   |
| Accessibility and quality         | Zero matrix diagnostics or violations; minimum computed contrast 7.867507:1  |
| Browser                           | Chromium `159.0.8154.6`                                                      |
| Real eager release bytes          | 754,827 baseline → 755,316 candidate; 489 added bytes against strict `< 500` |

The geometry fixtures are `basic`, `graph-features`, `wide-title` and
`unicode-multiline`. The quality matrix exercises `classic` and `handDrawn` across
`default`, `dark`, `forest` and `neutral`. Strict and loose defensive fixture
observations, accessible names and associations, geometry measurements and bundle
provenance remain in the original [quality report](./hosted/53166687532/workspace-evidence/carepath-quality.json).
Axe reports `color-contrast` as incomplete; the dedicated computed-contrast checks
passed and their measurements are retained. These finite checks do not establish
universal geometry, security, aesthetic or clinical correctness.

The baseline release comes from `1bf6d9851eb8b90faeec0e7c42e0c756839551c4`.
Baseline and candidate use esbuild `0.28.2` with the same options hash. The retained
bundle reports include the real static-entry closure, lazy Carepath chunk and
source-input manifests. No timing, case-count, contrast, geometry or bundle budget
was increased for acceptance.

## Receipt and review integrity

All [36 task receipts](./hosted/53166687532/task-receipts/) are original hosted
bytes. Each task digest and ordered command array was compared with the catalogue
at the qualified implementation commit; every test-first and verification command
returned zero. The profile covers T01-01–08, T02-01–12, T03-01–10 and T04-01–06.

The [receipt source inventory](./receipt-source-inventory.json) distinguishes
committed source files, retained artifact bytes and raw inputs absent from the
ZIP. It confirms 657 committed file hashes and 227 artifact file hashes against
the receipts. T01-06's timestamped context-smoke slice was regenerated during
execution and differs from its previously committed output. The original ZIP
does not contain that regenerated file; its receipt hash and execution report
remain, and the missing bytes have not been reconstructed. Installed dependencies,
directory fingerprints and some parser build outputs are represented by their
receipt hashes; this checkpoint makes no independent replay claim for absent raw
bytes.

The retained [v9 source manifest](./local/review-inputs-v9.json) matches all 84
reviewed files at the qualified commit. Its [agent review](./local/agent-review-role-fallback-scope-v9.json)
preserves the conditional pre-qualification verdict and the requirement for actual
Chromium. The later hosted run supplies that execution evidence. The local role
regression retains its 40-pass/eight-fail result and later 48-pass result with the
same test bytes; those local checks are distinct from the hosted browser results.
Agent review shares project context and does not constitute independent human or
clinical review.

## Preserved failed attempts

The [prior-attempt register](./prior-attempts.json) retains original reports,
artifact hashes and source revisions for each failed hosted attempt:

| Run                                                                           | Source     | Observed stopping condition                                                                               |
| ----------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------- |
| [53151978611](https://github.com/edithatogo/mermaid/actions/runs/53151978611) | `32b4ae66` | Browser callback serialization referred to a host-only helper; 35/36 tasks passed                         |
| [53155971529](https://github.com/edithatogo/mermaid/actions/runs/53155971529) | `fe4ff83d` | Eleven edge/title ownership diagnostics after actual rendering; 35/36 tasks passed                        |
| [53161935055](https://github.com/edithatogo/mermaid/actions/runs/53161935055) | `551ccb40` | Five browser harness failures at the legacy SVG matrix API boundary; production task sequence not reached |
| [53163469658](https://github.com/edithatogo/mermaid/actions/runs/53163469658) | `94561d45` | Four geometry fixtures passed, followed by 32 exact-role-equality diagnostics; 35/36 tasks passed         |

Earlier local fuzz and installation failures remain in the unchanged
[T02 implementation record](../t02-20270101/README.md) and earlier dated acceptance
directories. The [production context](../../tracks/track_03_geometry_visual_quality/carepath-production-20270101.md)
retains the repair history. No later pass changes an earlier failed outcome.

## Acceptance boundary and receiving

`productionGrammarAcceptance` and `productionRenderingAcceptance` are true for this
manual profile. `providerInvoked` and broad provider-driven
`productionDiagramAcceptance` remain false. The catalogue contains 42 tasks, of
which 39 apply to an installed checkout. Provider tasks T04-07–09 and portable
overlay tasks T04-10–12 are outside this 36-task profile.

The separate provider lane remains responsible for its own current state,
authorized provider execution, phase commits, capabilities and accepted archive.
This checkpoint does not change that lane or `conductor/capabilities.json`.

This record binds the verified implementation at `842108e89f36bc0fdc6cc97d4660fff9fae9fd21`.
It is written later and does not claim that the implementation run qualified the
checkpoint's own future commit. Publication of the later checkpoint requires fresh
exact-source CI. Downstream rcagent must receive the exact published Gitlink and
pass its own protected receiving checks. Those later results belong to their own
receipts; they are not inferred from this source qualification.
