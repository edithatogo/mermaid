# Safety, privacy and integration-boundary review

## Review identity and scope

- Requested client date: **31 December 2026**, Australia/Brisbane.
- Reviewer role: **safety/privacy and integration boundaries**, AI agent `hosted_acceptance`.
- Declared model family: GPT-6 Astra Pro. Exact serving model revision is unavailable.
- Reviewed source state: the working-tree bytes identified below, before the receiving submodule pin is finalised. rcagent base: `29c4ad9fc9bceddf047137f60a7f3b2ea0bd7068`; Mermaid source baseline: `7a027f757cbecf87d93cb7da591506b66f6f134d`.
- Scope: the eight rcagent documentation/navigation files, the intended workspace boundary, source/submodule pins, provider defaults, fixture provenance and complete harness lockfile.
- Exclusion: the workflow authored by this reviewer is **not** represented as independently reviewed here. Root retains execution acceptance; the evidence-integrity reviewer retains receipt reconciliation.

## Findings and disposition

| ID  | Observation                                                                                                                                                                                                                                                                                        | Disposition                                                                                                                                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S01 | The rcagent additions retain public/synthetic inputs, separate clinical and release authority, and distinguish the existing external-diagram package from the monorepo workspace. No private case material is introduced in the inspected additions.                                               | No safety/privacy blocker identified in this bounded source review.                                                                                                                                               |
| S02 | `.agents/workspaces/mermaid-conductor` is an optional engineering checkout, with its own nested Conductor installation. The documentation keeps the v12.3.0 plan separate from v13 contribution lanes, rcagent's root plugin and IR acceptance.                                                    | Appropriate integration boundary; preserve these distinctions when recording the final pin.                                                                                                                       |
| S03 | Git ancestry verification succeeded for the authentic Mermaid pin. The nested Conductor index entry is mode `160000` at `6e8f9a860bcdd6a2c423473c12e745200688c633`; its checked-out HEAD and stored official origin match, and its worktree is clean.                                              | Source/pin consistency observed. This is not a production-diagram or hosted-execution result.                                                                                                                     |
| S04 | `invokeWorker` requires an explicitly configured command worker or both Gemini credential and model settings. Missing configuration raises a blocker. Bootstrap defaults global Gemini registration to false. The reviewed source has no fabricated provider response or implicit model selection. | Keep provider execution outside this installation's acceptance claim. A later configured worker is trusted executable code, not a sandbox. No provider or credential was invoked or inspected during this review. |
| S05 | The harness lockfile is complete, byte-identical to the recovered overlay, with root dependency declarations matching its package manifest. All 121 non-root package entries contain a version and integrity value. The new narrow ignore exception makes this file eligible for version control.  | Verified lockfile completeness. At inspection it was still untracked; root must include it in the final workspace commit and verify receiving bytes.                                                              |
| S06 | The rcagent record still has `commit: null` and `integration_in_progress`; its `.gitmodules`/index did not yet contain the new workspace entry. The plan intentionally leaves receiving reconciliation open.                                                                                       | Remaining integration gate, not an approval request. Do not claim a received submodule until its remote commit, mode-160000 entry, nested checkout and current receipts are verified.                             |

Harness lockfile SHA-256: `4cc9401fcc5c1166844ec9af3d36e2a1015ff1bbd4035637291106cd1f6b781c`.
It parses as npm lockfile version 3 with 122 package entries including the root.

## Recommendation and limits

Proceed with the already-authorised public/synthetic repository integration after finalising the lockfile and receiving pin. Preserve failed and unexecuted gates, and rerun the installed doctor and prerequisite receipt chain in the receiving checkout. This review does not establish hosted CI, Chromium execution, complete synthesis, clinical validity, deployment readiness, or residual-risk acceptance. Runtime flags and workflow definitions are not execution evidence.

The reviewer used bounded source inspection, JSON/lock consistency checks and read-only Git identity checks. No exploit exercise, new payload, private-data access, provider run or external message was performed. The agent shares the model family, parent context and workspace with the other reviewers; errors can be correlated. This is a separate review role with explicit scope, not independent human assurance or a proof of security.

## Exact inspected file identities

These SHA-256 values identify the inspected working-tree files. Later edits require reconciliation against this snapshot; the table is not a claim that the worktree was already committed or clean.

| Repository | File                                                                                                | SHA-256                                                            |
| ---------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `rcagent`  | `conductor/tracks/investigation-representations_20261130/mermaid-conductor-workspace-20261231.md`   | `e695508b1acadbf1d7ca4724d38da49436fa85c28f02e0eaab1e3707df2e8b8c` |
| `rcagent`  | `conductor/tracks/investigation-representations_20261130/mermaid-conductor-workspace-20261231.json` | `5c2ed61546ed58388b2dfff1628d25054655d24cca7ff21417507ae675149487` |
| `rcagent`  | `conductor/tracks/investigation-representations_20261130/index.md`                                  | `27fa908102744f6263edeb67387c1faffd495a5599a384cdb9d409e6a7e40501` |
| `rcagent`  | `conductor/tracks/investigation-representations_20261130/plan.md`                                   | `759639eca65f508abe9af764542965872a708e288baad6608ff0baa28fcb6c5c` |
| `rcagent`  | `conductor/tracks/investigation-representations_20261130/metadata.json`                             | `d9f0b673b1012cb4a1818155dc47a82e3c0c9789cafe8e7302640d09d98197e7` |
| `rcagent`  | `conductor/tracks/investigation-representations_20261130/fit-gap.md`                                | `38b11cd502d6059ffbc48fd4f10a5c605c3f4e1c0f956940478102336264b591` |
| `rcagent`  | `skills/mermaid-diagram-synthesizer/SKILL.md`                                                       | `70f2cca9c33ca380f102e7134f8762dee8f1d932a93e9adea67b10fb507243ce` |
| `rcagent`  | `skills/mermaid-diagram-synthesizer/references/provenance.md`                                       | `db4828b09188feab9e632ecf356922a93e9f23547a7f3cd32fd0648bfe079bd3` |
| `rcagent`  | `.gitmodules`                                                                                       | `30ccd99c7f87e320a0f326456167f7f32ee647f0b1f9fcc9c0f82ee653cf4cca` |
| `mermaid`  | `.gitignore`                                                                                        | `b931f0b677f729938768de4ecb3f65342a6feaf8612e19967531251e1bb1a96f` |
| `mermaid`  | `.gitmodules`                                                                                       | `aa1c4651d8537fcb00ed7777816f08cdff3deb749309262d731b231f1c61e2df` |
| `mermaid`  | `conductor/installation.md`                                                                         | `7acb128166ae8a25dd9efc5e50ecde7e0c9d124d8fbdece704ca692023fcd5e5` |
| `mermaid`  | `scripts/mermaid_source.py`                                                                         | `6ef312c6dc4a0d66e54c32ce320a768e9c830433fb91fcd69f2c3f2bed81db8f` |
| `mermaid`  | `scripts/bootstrap-conductor.sh`                                                                    | `3679374d6d26428aff5bc33906358d33147f804d3255c71306fde2205fe0237d` |
| `mermaid`  | `scripts/conductor-doctor.py`                                                                       | `035293cbd62c32b1e01a27299f9734f9f945d1abd18efae32dc91cca9d68d124` |
| `mermaid`  | `scripts/acceptance-preflight.py`                                                                   | `59a87b2ddc4b79e601696a275d4e884bfb4628bf2cfdad66ddf28a1b760419ec` |
| `mermaid`  | `skills/mermaid-diagram-synthesizer/package.json`                                                   | `60a9b766973aaf7f9fb8547870dd0f535fdc163e0293d320bacbb91a22e7b415` |
| `mermaid`  | `skills/mermaid-diagram-synthesizer/package-lock.json`                                              | `4cc9401fcc5c1166844ec9af3d36e2a1015ff1bbd4035637291106cd1f6b781c` |
| `mermaid`  | `skills/mermaid-diagram-synthesizer/scripts/lib/worker.ts`                                          | `162eaa7e9462b670d7d2273ea5c8fac57d4025d1824ca84117449dfbf66db26a` |
| `mermaid`  | `skills/mermaid-diagram-synthesizer/scripts/lib/process.ts`                                         | `0a097a34d5413141466c3bd3e2095239e0ab68682f3096ef0b976544356bae52` |
| `mermaid`  | `skills/mermaid-diagram-synthesizer/scripts/orchestrate-diagram.ts`                                 | `f05f8d6008fd48794933b91015cfac0229d59691ae49b538a958baae7ad7c44f` |
| `mermaid`  | `skills/mermaid-diagram-synthesizer/tests/fixtures/grammar/manifest.json`                           | `6ab4938fe68e4a83e36196622cecd60f8cae01f9149fc543cbedf050e6902f98` |
| `mermaid`  | `skills/mermaid-diagram-synthesizer/tests/fixtures/browser/manifest.json`                           | `07fdff708f293d061ee18d0c5741f9aa01a6d85bd3bf064e8672572ba293be15` |
