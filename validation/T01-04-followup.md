# T01-04 follow-up: pinned Conductor installation

**Scope:** `track_01_context_engine_ast / T01-04`.
**Status:** blocked for actual pinned installation; offline integration mechanics verified.
**Date:** 2026-11-19 (Australia/Brisbane).

## Source identities

- Mermaid revision: `7a027f757cbecf87d93cb7da591506b66f6f134d`.
- Conductor revision: `6e8f9a860bcdd6a2c423473c12e745200688c633`.
- GitHub connector independently read the two pinned source trees, including
  Conductor `plugin.json` and all six `skills/*/SKILL.md` entry points. This
  establishes remote source availability, **not local installation**.

## Test-driven correction

An end-to-end Git integration test first failed when a valid trusted upstream
Conductor origin was transported through a local `url.*.insteadOf` mirror.
`git remote get-url origin` returns the transport-expanded URL, so the bootstrap
misdiagnosed the checkout even when its recorded origin was correct.

Both `scripts/bootstrap-conductor.sh` and `scripts/conductor-doctor.py` now
compare `git config --local --get remote.origin.url` to the official URL.
The exact Git commit SHA and the mode `160000` gitlink remain mandatory, so
rewrites cannot substitute another source. The test also changes the stored
origin to a different URL and confirms that even a rewrite making it look
trusted is rejected. The end-to-end local fixture exercises:

1. A real Git Mermaid-shaped fixture with a fixture commit, and a real Git
   Conductor-shaped fixture with a different fixture commit.
2. A network-free, URL-rewritten Git submodule install and a second idempotent
   bootstrap execution.
3. Registered `.gitmodules` URL/path, real submodule gitlink, clean checkout,
   all six skills, bridge commands, and preservation of both root instructions.
4. A positive installed-doctor result against **fixture pins only**, followed
   by a negative spoofed-origin regression.

This does not validate the authenticity of a Mermaid checkout, and its fixture
pins are test-only replacements. The production scripts still demand the real
source identities listed above.

## Executed local verification

- `python3 -m unittest discover -s tests -p test_conductor_setup.py -v`:
  13 tests passed after the fix; the new test failed before the fix.
- `bash -n scripts/bootstrap-conductor.sh`: passing.
- The container cannot resolve or open external Git transport and has no
  checked-out Mermaid source at the pinned revision. The authenticated GitHub
  connector can read upstream source but does not provide a writable upstream
  Mermaid worktree or networked shell.

## Strict T01-04 admission

In an authorised Mermaid Git checkout containing the pinned commit, run:

```bash
python3 mermaid-conductor/scripts/apply-overlay.py --target mermaid --bootstrap
cd mermaid
python3 scripts/conductor-doctor.py --mode installed
python3 scripts/conductor-task.py --verify T01-04
```

The final command is the sole atomic receipt authority. No `[x]` marker or
passing receipt is produced by this follow-up in the overlay alone.

## Runnable hosted admission path

The `pinned-mermaid-integration` job now executes the **actual atomic task
verifiers** in dependency order, T01-01 → T01-02 → T01-03 → T01-04, after
installing the upstream Conductor into the pinned Mermaid checkout. A distinct
artifact upload requires `T01-04.json` to exist; if it does not, the job fails.
This closes the previous CI gap in which a doctor pass was reported without the
source-bound T01-04 task receipt. These hosted steps have **not** been executed
in this local session. The workflow configuration regressions pass (3 tests).

## Final local checks and atomic receipts

- Python regressions: **62 passed, 0 failed**, run as two complete suites
  (`test_conductor_tasks`, 24 tests; remaining test modules, 38 tests).
- Node source-contract regressions: **9 passed, 0 failed**.
- Conductor setup module: **13 passed**, including offline mirror install,
  idempotent retry and spoofed-origin rejection.
- CI workflow module: **3 passed**, including the T01-04 receipt requirement.
- `scripts/conductor-task.py --check`: valid 42-task catalog.
- `scripts/conductor-doctor.py --mode overlay`: prepared.
- Source-bound atomic task receipts refreshed: **T01-01, T01-02, T01-03 pass**.
- `scripts/conductor-task.py --verify T01-04`: **blocked (exit 2)**. Its
  named input `packages/mermaid/package.json` is absent, as are the Conductor
  submodule and `.gitmodules`. No T01-04 success receipt was emitted.

The prior four paragraphs concern current offline/fixture validation. They
must not be construed as an actual successful pin install. A network-enabled
GitHub Actions run of the authored workflow (or an authenticated writable
Mermaid worktree containing authentic Git objects) is still required.
