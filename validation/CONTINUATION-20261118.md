# Mermaid Conductor: continuation implementation and acceptance boundary

18 November 2026 (Australia/Brisbane). This is a **local portable-overlay** implementation, not a mutation of `mermaid-js/mermaid` or a completed diagram synthesis.

## Implemented (test-first, bounded changes)

1. **Pinned Conductor verification** — `scripts/conductor-doctor.py` now demands a unique registered `.gitmodules` URL/path, the exact Git index gitlink (mode 160000) at the pinned revision, a real submodule HEAD/origin, and the six-file compatibility bridge. Copied or improvised plugin directories cannot satisfy installed mode. Track 01 was corrected from completed to in progress; completed native tracks with pending atomic tasks are rejected.
2. **Atomic task receipts** — `scripts/conductor-task.py` runs the declared test-first command before verification (recording both), checks every read-only context checksum as well as inputs/outputs, and rechecks after execution. Existing receipts lacking that evidence are invalid. A passing test-first command does not prove that the agent initially demonstrated a RED regression; the agent must preserve that evidence separately. Scope restrictions distinguish a portable overlay from an installed Mermaid worktree.
3. **Final production evidence auditor** — `scripts/verify-production-acceptance.py` rejects unrelated/out-of-order Git phase commits, archives not reachable from HEAD, required source not tracked in the archive commit, and post-archive modifications. These reject acceptance reports whose JSON is otherwise well-formed but whose Git evidence does not correspond to the implementation.
4. **Reproducible installer and manifest** — `scripts/manifest-overlay.py` enumerates tracked and nonignored untracked sources and their exact SHA-256 hashes, excluding itself and rejected symlinks. `scripts/apply-overlay.py` now installs the Python regression tests required by Mermaid task receipts while preserving upstream instructions, existing tests and CI. Overlay-only maintenance tests and the overlay's CI workflow are not injected into Mermaid.
5. **CI workflow** — `.github/workflows/mermaid-conductor-acceptance.yml` checks out the exact Mermaid source revision `7a027f757cbecf87d93cb7da591506b66f6f134d`, installs pinned Conductor, installs Node/pnpm/npm dependencies, runs TypeScript checks, exercises live Chromium and runs the actual Mermaid build. This is a *defined* workflow; no hosted run is claimed.
6. **Lower-capability agent queue** — `conductor/task-catalog.json` and generated instruction pages now define 42 atomic tasks: the original 39 plus CI, installer/scope, and manifest maintenance. Every task has one execution scope, owned files, test-first command, verification command(s), prerequisites, blocker policy and dependent task references. Source-bound execution status is local, not assumed from the Markdown checkboxes.

## Verified commands

Eight task receipts were renewed before the final manifest check, with source-bound evidence summarised in `validation/continuation-task-receipts.json`; the portable artifact does not include the local ignored receipts. After generating the final source manifest, task `T04-12` is verified separately.

The exact Python result is **51 tests passed, 0 failed, in 63.006 seconds**, captured in `validation/continuation-python-tests.log`. The manifest check, Conductor doctor, task catalogue, task pages and bootstrap syntax should all pass in this portable overlay. The installed-mode, production preflight and final acceptance commands are expected to return exit 2 and diagnose missing real-checkout/backend/browser evidence.

```bash
python3 -m unittest discover -s tests -v
python3 scripts/conductor-doctor.py --mode overlay
python3 scripts/conductor-task.py --check
python3 scripts/generate-task-pages.py --check
python3 scripts/manifest-overlay.py --check
bash -n scripts/bootstrap-conductor.sh
python3 scripts/conductor-doctor.py --mode installed
python3 scripts/acceptance-preflight.py --diagram carepath
python3 scripts/verify-production-acceptance.py --diagram carepath
```

## Boundaries not passed

- The container cannot resolve `github.com` from its shell, so the actual Mermaid checkout and pinned upstream Conductor submodule cannot be cloned here. The GitHub connector confirms read access but no upstream write permission; there is no established writable Mermaid fork in this task.
- The local Node distribution has neither a populated harness `node_modules` nor the pinned pnpm executable. TypeScript harness regressions, production Mermaid type/build checks and package installation were **not rerun** in this session. Do not combine historical TypeScript test counts with the current Python suite.
- Chromium was attempted directly with headless/no-sandbox flags but timed out before returning page DOM. Actual Playwright geometry/security/look-theme acceptance is therefore **blocked**, not skipped-as-passed.
- No authorised provider or local worker generated a `carepath` Mermaid diagram, and no production diagram gate/committed archive passed. The independent production auditor only verified negative and positive *structural fixtures* of its own proof logic.
- The GitHub Actions workflow has not been triggered from a hosted repository. Its successful local syntax/configuration assertions do not establish that it ran successfully.

## Next authorised sequential implementation

1. Apply the overlay to a writable checkout of the pinned upstream Mermaid revision, install the pinned Conductor submodule, and obtain an `installed` doctor pass (`T01-04`). Preserve upstream files and avoid publishing changes to a repository without write permission.
2. Install toolchain dependencies and complete remaining context, parser, renderer and browser tasks by `python3 scripts/conductor-task.py --next`, preserving real test-first evidence and source-bound receipts. Overlay-only packaging tasks are excluded automatically inside the installed checkout.
3. Configure a permitted synthesis provider, generate the real `carepath` diagram, run the full fixed gate sequence, capture the exact source and build artifacts, and only then use `verify-production-acceptance.py` to decide admission.
