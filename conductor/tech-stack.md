# Technical stack and reproducibility

## Inspected source baseline

| Component                                 | Pinned observation                                                     |
| ----------------------------------------- | ---------------------------------------------------------------------- |
| Mermaid repository                        | `mermaid-js/mermaid`                                                   |
| Mermaid source revision                   | `7a027f757cbecf87d93cb7da591506b66f6f134d`                             |
| Mermaid package version                   | `12.3.0`                                                               |
| Node requirement                          | `>=22.12.0`                                                            |
| Node used for local infrastructure checks | `24.24.0`                                                              |
| Package manager                           | `pnpm@10.30.3`, with integrity suffix recorded in `ast-contracts.json` |
| TypeScript declarations                   | Root `~5.8.3`; Mermaid package `~5.7.3`                                |
| Conductor submodule revision              | `6e8f9a860bcdd6a2c423473c12e745200688c633`                             |
| Mermaid lockfile SHA-256                  | `491bd71f2f09902927380c6c51b1ef0dcf31b4751a96129b039f7612c424c599`     |

Declared dependency ranges are not resolved-version claims. The repository lockfile and extracted artifact preserve the actual baseline. Refresh AST contracts after changing source or dependencies.

## Mermaid interfaces and tools

| Concern                             | Live location or declared package                                                            |
| ----------------------------------- | -------------------------------------------------------------------------------------------- |
| Diagram/parser/DB interfaces        | `packages/mermaid/src/diagram-api/types.ts`                                                  |
| Parser helper                       | `packages/mermaid/src/diagrams/common/parser/runChevrotainParse.ts`                          |
| Accessibility helper implementation | `packages/mermaid/src/diagrams/common/commonDb.ts`                                           |
| Mermaid config type                 | `packages/mermaid/src/config.type.ts`, generated from schema                                 |
| Configuration schema                | `packages/mermaid/src/schemas/config.schema.yaml`                                            |
| Diagram registration                | `packages/mermaid/src/diagram-api/diagram-orchestration.ts`                                  |
| Diagram default-config key registry | `MERMAID_CONFIG_DIAGRAM_KEYS` in `.build/jsonSchema.ts`; append only the new key when needed |
| Viewport helper                     | `packages/mermaid/src/rendering-util/setupViewPortForSVG.ts`                                 |
| Theme factory                       | `packages/mermaid/src/themes/theme-default.js`                                               |
| Chevrotain                          | Mermaid declares `~13.2.0`                                                                   |
| D3                                  | Mermaid declares `^7.9.0`                                                                    |
| Rough.js                            | Mermaid declares `^4.6.6`, with its existing repository patch                                |
| Dagre integration                   | `dagre-d3-es` `7.0.14` and existing rendering utilities                                      |
| Release bundler                     | esbuild, through `.esbuild/util.ts` and `.build/common.ts`                                   |
| Development bundler                 | Vite; this is not the release bundle budget source                                           |
| Repository lint                     | ESLint and Prettier; do not assume an oxlint command exists                                  |

## Isolated harness dependencies

The private package is `skills/mermaid-diagram-synthesizer/package.json`. Its `package-lock.json` pins the full npm dependency graph without changing Mermaid's pnpm workspace.

| Dependency      | Direct version |
| --------------- | -------------- |
| TypeScript      | `5.8.3`        |
| ts-morph        | `28.0.0`       |
| tsx             | `4.23.15`      |
| Vitest          | `4.1.11`       |
| Chevrotain      | `13.2.0`       |
| fast-check      | `4.10.2`       |
| Playwright test | `1.65.1`       |
| axe-core        | `4.14.1`       |
| RBush           | `4.0.1`        |
| esbuild         | `0.28.1`       |
| Vite            | `7.3.7`        |
| YAML            | `2.8.1`        |
| Prettier        | `3.6.2`        |

## Installation and local verification

Run from the Mermaid repository root after applying the overlay:

```bash
bash scripts/bootstrap-conductor.sh
npm ci --prefix skills/mermaid-diagram-synthesizer --ignore-scripts
npm --prefix skills/mermaid-diagram-synthesizer run typecheck
npm --prefix skills/mermaid-diagram-synthesizer test
npm --prefix skills/mermaid-diagram-synthesizer run browser:install
RUN_BROWSER_TESTS=1 npm --prefix skills/mermaid-diagram-synthesizer test -- tests/quality.test.ts
```

The first command pins only the Conductor submodule and preserves existing project instructions. It generates a local Gemini bridge because the pinned upstream is now a plugin containing skills. The relative `.gemini/extensions/conductor` link is not global CLI registration. When Gemini CLI is installed, `bash scripts/bootstrap-conductor.sh --register-gemini` requests its supported local-extension registration command.

The pinned Mermaid `.gitignore` excludes `.agents/`. Bootstrap therefore force-adds only the explicitly requested Conductor gitlink, leaving the ignore rule intact. If recording the generated bridge in Git, stage that owned bridge path explicitly; do not force-add unrelated contents of `.agents/`.

## Mermaid repository commands

```bash
pnpm install --frozen-lockfile
pnpm --filter mermaid types:build-config
pnpm exec vitest run packages/mermaid/src/diagrams/usecase
pnpm test:check:tsc
pnpm test
pnpm build
```

The root does not define `types:build-config`; use the `--filter mermaid` package command. The root `test` script includes lint and Vitest. A targeted existing-exemplar test is a setup check, not qualification of a new diagram.

## Synthesis provider

`orchestrate-diagram.ts` accepts either a configured `CONDUCTOR_WORKER_COMMAND` JSON argument vector or `GEMINI_API_KEY` with an explicit `CONDUCTOR_MODEL`. The external command exchanges a structured request/response over standard input/output. The direct API path uses `generateContent`. No provider credentials, model choice, or external subscription are bundled. Provider absence produces a blocked track.
