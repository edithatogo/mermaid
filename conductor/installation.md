# Mermaid Conductor engineering workspace

This branch carries the complete plan and executable harness for `rcagent`'s
optional `.agents/workspaces/mermaid-conductor` submodule. Start with
[the project index](index.md) and [the 42-task catalogue](task-catalog.json).
These four tracks retain their original identifiers; they do not replace
`rcagent`'s tracks or its existing external-diagram package.

## Source lineage

| Component               | Pinned source                                                                   |
| ----------------------- | ------------------------------------------------------------------------------- |
| Mermaid                 | `mermaid-js/mermaid` at `7a027f757cbecf87d93cb7da591506b66f6f134d`              |
| Recovered overlay       | `106c7227e9cec62bf9dd0b83e92bcfe063bc0a13`                                      |
| Original bundle SHA-256 | `9d978153da52f5203380eb13344de9c907266581685747c30f69d6864304ecf4`              |
| Nested Conductor        | `gemini-cli-extensions/conductor` at `6e8f9a860bcdd6a2c423473c12e745200688c633` |
| Workspace remote        | `https://github.com/edithatogo/mermaid.git`                                     |
| Workspace branch        | `conductor/mermaid-plan-20261231`                                               |

The plan targets Mermaid 12.3.0. This dedicated branch preserves that baseline;
the fork's current `develop` and Mermaid v13 contribution branches are separate.
Installation does not establish v13 compatibility or upstream acceptance.

## Initialise and verify

From `rcagent`:

```bash
git submodule update --init --recursive -- .agents/workspaces/mermaid-conductor
cd .agents/workspaces/mermaid-conductor
bash scripts/bootstrap-conductor.sh
python3 scripts/conductor-doctor.py --mode installed
python3 scripts/conductor-task.py --check
python3 scripts/generate-task-pages.py --check
```

The installed doctor checks real Mermaid ancestry, the nested mode-160000 Git
entry, Conductor's stored origin and exact commit, clean plugin content, the
Gemini bridge and managed context pointers. Global Gemini registration is
separate and optional.

Use the package manager pinned by Mermaid's manifest:

```bash
corepack enable
corepack prepare pnpm@10.30.3 --activate
pnpm install --frozen-lockfile --ignore-scripts
pnpm --filter mermaid rebuild canvas
pnpm --filter mermaid exec node -e "const { createCanvas } = require('canvas'); if (!createCanvas(2, 2).getContext('2d')) throw new Error('Canvas 2D initialization failed');"
npm ci --prefix skills/mermaid-diagram-synthesizer --ignore-scripts
npm exec --prefix skills/mermaid-diagram-synthesizer -- playwright install --with-deps chromium
```

The installed acceptance workflow uses Node 24.24.0, pnpm 10.30.3, actual
Chromium, the complete harness suite, Mermaid type checking and the full build.
The original 30 infrastructure contracts are T01-01–08, T02-01–08,
T03-01–08 and T04-01–06. The current provider-independent workflow additionally
verifies T02-09–12 and T03-09–10, for 36 tasks. The hosted synthesis workflow
runs the actual provider/controller sequence and then verifies all 39 installed
tasks, including T04-07–09, in dependency order. A workflow definition or a provider
pause is not a passing result; retain the executed reports and source-bound
receipts.

Canvas is an existing locked dependency explicitly allowed by the repository's
build policy. Its targeted rebuild and real 2D probe are necessary for the
cross-diagram integration suite after installation with scripts disabled. A
missing native Canvas module must not be handled by excluding a diagram test.

## Evidence and update procedure

Local task receipts live under ignored `conductor/.runtime/task-receipts/`.
The verifier checks source and dependency hashes before reusing them. Generate
the live contract and routing snapshots before verifying T01-05 and T01-06.
After moving or recloning the checkout, rerun the installed doctor and
T01-01–04 because the nested submodule's local Git pointer can differ.

The grammar and browser fixtures qualify harness behaviour. Production-diagram
acceptance still requires a real implementation, grammar/DB/rendering evidence,
before/after bundle measurements and the complete orchestration sequence.
The infrastructure workflow does not invoke a synthesis provider. T04-10–12
maintain the original portable overlay and are not installed-checkout tasks.

Update this dependency by reviewing a new workspace commit, rerunning its checks,
then committing the new `rcagent` gitlink with its Track 18 evidence. Rollback is
a normal revert of that receiving gitlink and navigation change.

## Historical Carepath qualified checkpoint

[Native run 53233919341](https://github.com/edithatogo/mermaid/actions/runs/53233919341) accepted all 39 installed tasks at
`11c7e48ecb8a6888e2685cc33a0e6db92f089cb7`. The [quality5 acceptance record](acceptance/quality5-20270102/README.md)
retains the original artifact, actual provider provenance, sequential gate reports,
fresh task receipts and distinct bundle baselines. The [quality4 records](acceptance/reconciliation-20270101/README.md)
remain immutable history.

Completed-checkpoint replay `53237700558` and Mermaid PR #6 received this
historical source as `33247f05f47633f23fcce7fa0c489fc497085911`. Protected rcagent
PR #383 then received the exact pin at
`fba5fb4e60b7c90e3e8930f888af702acb4606a8`. The current Usecase production target
requires its own complete gate receipts, source receiving and protected gitlink
update. The workspace and nested Conductor baseline pins above are unchanged.
