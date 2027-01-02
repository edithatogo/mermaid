import { lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';
import {
  argumentsFor,
  existingWithinRoot,
  isMain,
  jsonFile,
  optionsFrom,
  safeOutputWithinRoot,
  withinRoot,
  writeJson,
} from './lib/gate.js';
import { command, mustRun } from './lib/process.js';
import { completeGateSequence, requireCompleteDiagram, runGateSequence } from './lib/run-gates.js';
import type { GateCommand } from './lib/run-gates.js';
import {
  applyProposal,
  assertAllowedPath,
  currentStageFiles,
  existingProductionRenderingFiles,
  invokeWorker,
  preserveExistingWiring,
  sha256,
  validatePendingRequest,
  WorkerAwaitingProvider,
} from './lib/worker.js';
import type { SynthesisStage, WorkerRequest } from './lib/worker.js';

type Phase = 'context' | SynthesisStage;
type PhaseState = 'pending' | 'in_progress' | 'completed' | 'blocked' | 'awaiting_provider';
type QualificationKind = 'new-diagram' | 'adopted-grammar' | 'existing-production';
interface Metadata {
  track_id: string;
  type: 'feature';
  status: 'new' | 'in_progress' | 'completed' | 'blocked' | 'awaiting_provider';
  created_at: string;
  updated_at: string;
  description: string;
  diagramId: string;
  specificationHash: string;
  phases: Record<Phase, PhaseState>;
  commits: { phase: Phase | 'archive'; commit: string }[];
  attempts: Partial<Record<SynthesisStage, number>>;
  pendingChanges?: { path: string; sha256: string | null }[];
  pendingProvider?: {
    request: WorkerRequest;
    requestPath: string;
    requestSha256: string;
    attempt: number;
  };
  blocker?: string;
  adoptedSource?: string;
  qualificationKind?: QualificationKind;
  baselineSource?: string;
  qualityReopen?: { reason: string; attempt: number; history: string };
}
interface ContextSlice {
  schemaVersion: 1;
  diagramId: string;
  topology: string;
  stages: Record<SynthesisStage, unknown>;
}

export function trackId(name: string, spec: string, now: Date): string {
  if (!/^[a-z][\d_a-z-]{1,39}$/.test(name)) {
    throw new Error(
      'Use a 2–40 character lowercase diagram id containing letters, digits, underscores or hyphens.'
    );
  }
  if (!spec.trim() || spec.length > 32000) {
    throw new Error('Specification must contain 1–32000 characters.');
  }
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Brisbane',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(now)
    .replaceAll('-', '');
  return `diagram_${name}_${day}_${sha256(spec).slice(0, 8)}`;
}

function plan(metadata: Metadata): string {
  const markers: Record<PhaseState, string> = {
    pending: ' ',
    in_progress: '~',
    completed: 'x',
    blocked: '!',
    awaiting_provider: '!',
  };
  const descriptions: Record<Phase, string> = {
    context:
      'Extract live contracts, route the topology, and capture the unmodified bundle baseline.',
    grammar:
      'Synthesize parser/model/DB and pass grammar, 1000-case fuzzing, state-isolation, AST and repository tests.',
    layout:
      'Synthesize and wire the renderer, regenerate configuration, type-check, build and pass geometry.',
    quality:
      'Pass eight theme/look cells, security, accessibility and bundle gates; finish syntax documentation and changeset.',
  };
  return `# Implementation plan: ${metadata.diagramId}\n\n${Object.entries(metadata.phases)
    .map(([phase, state]) => `- [${markers[state]}] ${phase}: ${descriptions[phase as Phase]}`)
    .join(
      '\n'
    )}\n\n## Verification records\n\nRead [gate-report.json](./gate-report.json) for the latest gate sequence and [metadata.json](./metadata.json) for phase commits and attempt counts. A blocked stage has not been accepted.\n`;
}

async function commit(root: string, relativePaths: string[], message: string): Promise<string> {
  const stagedBefore = await mustRun('git', ['diff', '--cached', '--name-only', '-z'], root);
  const owned = (filename: string) =>
    relativePaths.some((relative) => filename === relative || filename.startsWith(`${relative}/`));
  if (
    stagedBefore
      .split('\0')
      .filter(Boolean)
      .some((filename) => !owned(filename))
  ) {
    throw new Error('Unrelated staged files prevent an automatic commit.');
  }
  await mustRun('git', ['add', '--', ...[...new Set(relativePaths)]], root);
  const staged = await command('git', ['diff', '--cached', '--quiet'], root);
  if (staged.exitCode === 1) {
    const identity = await command('git', ['var', 'GIT_AUTHOR_IDENT'], root);
    const fallback =
      identity.exitCode === 0
        ? []
        : ['-c', 'user.name=Conductor Automation', '-c', 'user.email=conductor@localhost'];
    await mustRun('git', [...fallback, 'commit', '-m', message], root);
  } else if (staged.exitCode !== 0) {
    throw new Error('Unable to inspect staged changes.');
  }
  return mustRun('git', ['rev-parse', 'HEAD'], root);
}

export async function dirtyFiles(root: string): Promise<string[]> {
  const result = await command(
    'git',
    ['status', '--porcelain=v1', '-z', '--untracked-files=all'],
    root
  );
  if (result.exitCode !== 0 || result.timedOut) {
    throw new Error('Unable to read worktree status.');
  }
  return result.stdout
    .split('\0')
    .filter(Boolean)
    .map((entry) => {
      if (/[CR]/.test(entry.slice(0, 2))) {
        throw new Error('Resolve worktree renames before automatic execution.');
      }
      return entry.slice(3);
    })
    .sort();
}

export async function validateResumeChanges(
  root: string,
  name: string,
  pending: Metadata['pendingChanges'],
  existingProduction = false
): Promise<void> {
  const expected = new Map((pending ?? []).map((file) => [file.path, file.sha256]));
  for (const filename of await dirtyFiles(root)) {
    if (!expected.has(filename)) {
      throw new Error(`Unrecorded worktree change blocks resume: ${filename}`);
    }
  }
  for (const [filename, digest] of expected) {
    if (
      ![
        'conductor/ast-contracts.json',
        'conductor/capabilities.json',
        'packages/mermaid/src/config.type.ts',
      ].includes(filename)
    ) {
      assertAllowedPath(name, 'quality', filename, existingProduction);
    }
    let actual: string | null = null;
    try {
      actual = sha256(await readFile(await existingWithinRoot(root, filename)));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
    if (actual !== digest) {
      throw new Error(`Unrecorded file content blocks resume: ${filename}`);
    }
  }
}

async function syncTrack(root: string, relative: string, metadata: Metadata): Promise<void> {
  metadata.updated_at = new Date().toISOString();
  await writeJson(withinRoot(root, `${relative}/metadata.json`), metadata);
  await writeFile(withinRoot(root, `${relative}/plan.md`), plan(metadata), 'utf8');
  const registryPath = withinRoot(root, 'conductor/tracks.md');
  const text = await readFile(registryPath, 'utf8');
  // Native Conductor status discovers canonical **Track: ...** list entries.
  // Blocked is kept as pending; metadata carries the blocker and no false completion marker.
  const marker =
    metadata.status === 'completed'
      ? 'x'
      : ['blocked', 'awaiting_provider'].includes(metadata.status)
        ? ' '
        : '~';
  const entry = `- [${marker}] **Track: ${metadata.track_id}** — ${metadata.diagramId}. [Track](./${relative.slice('conductor/'.length)}/index.md)${metadata.status === 'completed' ? ' · [Accepted capability](./capabilities.json)' : ''}`;
  const lines = text
    .split('\n')
    .filter((line) => !line.includes(`**Track: ${metadata.track_id}**`));
  await writeFile(registryPath, `${lines.join('\n').trimEnd()}\n\n${entry}\n`, 'utf8');
}

async function recordCapability(root: string, relative: string, metadata: Metadata): Promise<void> {
  const filename = withinRoot(root, 'conductor/capabilities.json');
  let registry: { schemaVersion: 1; diagrams: Record<string, unknown> } = {
    schemaVersion: 1,
    diagrams: {},
  };
  try {
    registry = await jsonFile<typeof registry>(filename);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }
  if (
    registry.schemaVersion !== 1 ||
    !registry.diagrams ||
    typeof registry.diagrams !== 'object' ||
    Array.isArray(registry.diagrams)
  ) {
    throw new Error('Unsupported accepted capabilities registry.');
  }
  const context = await jsonFile<ContextSlice>(withinRoot(root, `${relative}/context-slice.json`));
  const contractsPath = await existingWithinRoot(root, 'conductor/ast-contracts.json');
  const contractText = await readFile(contractsPath, 'utf8');
  const artifact = JSON.parse(contractText) as {
    contracts: { name: string; signature: string }[];
  };
  if (!Array.isArray(artifact.contracts)) {
    throw new Error('Final contract artifact lacks signatures.');
  }
  registry.diagrams[metadata.diagramId] = {
    track: relative,
    specification: metadata.description,
    specificationHash: metadata.specificationHash,
    qualificationKind: qualificationKind(metadata),
    ...(metadata.baselineSource ? { baselineSource: metadata.baselineSource } : {}),
    topology: context.topology,
    acceptedAt: metadata.updated_at,
    commits: metadata.commits,
    contractArtifact: {
      path: 'conductor/ast-contracts.json',
      sha256: sha256(contractText),
    },
    contractSignatures: artifact.contracts.filter((contract) =>
      [
        'DiagramDefinition',
        'DiagramDB',
        'MermaidConfig',
        'ThemeVariables',
        'setupViewPortForSVG',
      ].includes(contract.name)
    ),
  };
  await writeJson(filename, registry);
}

async function pathExists(filename: string): Promise<boolean> {
  try {
    await lstat(filename);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

function qualificationKind(metadata: Metadata): QualificationKind {
  return metadata.qualificationKind ?? (metadata.adoptedSource ? 'adopted-grammar' : 'new-diagram');
}

async function validateQualificationIdentity(
  root: string,
  metadata: Metadata,
  options: OrchestrateOptions
): Promise<void> {
  const kind = qualificationKind(metadata);
  const requested = options.requalifyExisting
    ? 'existing-production'
    : options.adoptExisting
      ? 'adopted-grammar'
      : undefined;
  if (
    !['new-diagram', 'adopted-grammar', 'existing-production'].includes(kind) ||
    (requested !== undefined && requested !== kind)
  ) {
    throw new Error('Resume cannot change the recorded qualification mode.');
  }
  if (
    metadata.qualificationKind !== undefined &&
    !/^[\da-f]{40}$/.test(metadata.baselineSource ?? '')
  ) {
    throw new Error('Qualification requires its immutable exact baseline source commit.');
  }
  if (metadata.baselineSource) {
    await mustRun('git', ['merge-base', '--is-ancestor', metadata.baselineSource, 'HEAD'], root);
  }
  const context = metadata.commits.find((entry) => entry.phase === 'context');
  if (context) {
    const original = JSON.parse(
      await mustRun(
        'git',
        ['show', `${context.commit}:conductor/tracks/${metadata.track_id}/metadata.json`],
        root
      )
    ) as Metadata;
    if (
      original.baselineSource !== metadata.baselineSource ||
      qualificationKind(original) !== kind
    ) {
      throw new Error(
        'The baseline source and qualification mode are immutable after context capture.'
      );
    }
  }
}

async function reopenQuality(
  root: string,
  relative: string,
  id: string,
  options: OrchestrateOptions
): Promise<Metadata> {
  const archived = `conductor/tracks/archive/${id}`;
  if ((await dirtyFiles(root)).length) {
    throw new Error('Quality reopening requires a clean worktree and index.');
  }
  if (await pathExists(withinRoot(root, relative))) {
    throw new Error('Quality reopening requires an archived track with no active twin.');
  }
  const metadataPath = await safeOutputWithinRoot(root, `${archived}/metadata.json`);
  const metadataBytes = await readFile(metadataPath);
  const metadata = JSON.parse(metadataBytes.toString('utf8')) as Metadata;
  await validateQualificationIdentity(root, metadata, options);
  if (
    metadata.track_id !== id ||
    metadata.diagramId !== options.name ||
    metadata.description !== options.spec ||
    metadata.specificationHash !== sha256(options.spec)
  ) {
    throw new Error(
      'Quality reopening requires the original track, diagram and exact specification.'
    );
  }
  const phases = ['context', 'grammar', 'layout', 'quality'] as const;
  if (
    metadata.type !== 'feature' ||
    metadata.status !== 'completed' ||
    !metadata.phases ||
    Object.keys(metadata.phases).length !== phases.length ||
    phases.some((phase) => metadata.phases[phase] !== 'completed') ||
    'pendingChanges' in metadata ||
    'pendingProvider' in metadata
  ) {
    throw new Error('Quality reopening requires all four completed phases and no pending work.');
  }
  for (const stage of ['grammar', 'layout', 'quality'] as const) {
    const count = metadata.attempts?.[stage];
    if (!Number.isSafeInteger(count) || count! < 1 || count! > (stage === 'quality' ? 4 : 5)) {
      throw new Error(
        'Quality reopening requires valid attempt counters and fewer than five quality attempts.'
      );
    }
  }
  const expectedPhases = [...phases, 'archive'];
  if (
    !Array.isArray(metadata.commits) ||
    metadata.commits.length !== expectedPhases.length ||
    metadata.commits.some(
      (receipt, index) =>
        receipt?.phase !== expectedPhases[index] || !/^[\da-f]{40}$/.test(receipt.commit)
    ) ||
    new Set(metadata.commits.map((receipt) => receipt.commit)).size !== expectedPhases.length
  ) {
    throw new Error(
      'Quality reopening requires ordered context, grammar, layout, quality and archive receipts.'
    );
  }
  const head = await mustRun('git', ['rev-parse', 'HEAD'], root);
  for (const [index, receipt] of metadata.commits.entries()) {
    if ((await mustRun('git', ['cat-file', '-t', receipt.commit], root)) !== 'commit') {
      throw new Error('Quality reopening receipts must identify real Git commits.');
    }
    await mustRun('git', ['merge-base', '--is-ancestor', receipt.commit, head], root);
    if (index > 0) {
      await mustRun(
        'git',
        ['merge-base', '--is-ancestor', metadata.commits[index - 1].commit, receipt.commit],
        root
      );
    }
  }
  const capabilityPath = await safeOutputWithinRoot(root, 'conductor/capabilities.json');
  const capabilityBytes = await readFile(capabilityPath);
  const capabilities = JSON.parse(capabilityBytes.toString('utf8')) as {
    schemaVersion: number;
    diagrams: Record<
      string,
      { track: string; specificationHash: string; commits: Metadata['commits'] }
    >;
  };
  if (
    capabilities.schemaVersion !== 1 ||
    !capabilities.diagrams ||
    typeof capabilities.diagrams !== 'object' ||
    Array.isArray(capabilities.diagrams) ||
    capabilities.diagrams[options.name]?.track !== archived ||
    capabilities.diagrams[options.name]?.specificationHash !== metadata.specificationHash ||
    JSON.stringify(capabilities.diagrams[options.name]?.commits) !==
      JSON.stringify(metadata.commits)
  ) {
    throw new Error('Quality reopening requires the matching accepted capability record.');
  }
  const nextAttempt = metadata.attempts.quality! + 1;
  const historyRoot = `${archived}/quality-reopen-history`;
  const history = `quality-reopen-history/attempt-${nextAttempt}`;
  await safeOutputWithinRoot(root, `${archived}/${history}/metadata.json`);
  if (await pathExists(withinRoot(root, `${archived}/${history}`))) {
    throw new Error('Quality reopening history is immutable; this attempt already has a record.');
  }
  const historyRootExisted = await pathExists(withinRoot(root, historyRoot));
  const originals = new Map<string, Buffer>([['metadata.json', metadataBytes]]);
  for (const filename of [
    'plan.md',
    'gate-report.json',
    'context-slice.json',
    'browser-gates.json',
    'final-context.json',
    'blocker.json',
  ]) {
    const source = await safeOutputWithinRoot(root, `${archived}/${filename}`);
    if (await pathExists(source)) {
      originals.set(filename, await readFile(source));
    } else if (filename === 'plan.md') {
      throw new Error('Quality reopening requires the existing archive plan.');
    }
  }
  const registryPath = await safeOutputWithinRoot(root, 'conductor/tracks.md');
  const registryBytes = await readFile(registryPath);
  const indexPath = path.resolve(
    root,
    await mustRun('git', ['rev-parse', '--git-path', 'index'], root)
  );
  const indexBytes = await readFile(indexPath);
  // Finish every eligibility check before withdrawing acceptance or moving the archive.
  metadata.status = 'in_progress';
  metadata.phases.quality = 'pending';
  metadata.commits = metadata.commits.slice(0, 3);
  metadata.qualityReopen = { reason: options.reopenQuality!, attempt: nextAttempt, history };
  delete metadata.blocker;
  delete capabilities.diagrams[options.name];
  let moved = false;
  try {
    await writeJson(capabilityPath, capabilities);
    await rename(withinRoot(root, archived), withinRoot(root, relative));
    moved = true;
    const destination = withinRoot(root, `${relative}/${history}`);
    await mkdir(destination, { recursive: true });
    for (const [filename, bytes] of originals) {
      await writeFile(path.join(destination, filename), bytes, { flag: 'wx' });
    }
    await writeFile(path.join(destination, 'capabilities.json'), capabilityBytes, { flag: 'wx' });
    await writeFile(
      path.join(destination, 'reopen.json'),
      `${JSON.stringify({ schemaVersion: 1, track: id, reason: options.reopenQuality, attempt: nextAttempt, previousHead: head }, null, 2)}\n`,
      { flag: 'wx' }
    );
    await syncTrack(root, relative, metadata);
    await commit(
      root,
      [archived, relative, 'conductor/tracks.md', 'conductor/capabilities.json'],
      `conductor(${id}): reopen quality attempt ${nextAttempt}`
    );
    return metadata;
  } catch (error) {
    if ((await mustRun('git', ['rev-parse', 'HEAD'], root)) !== head) {
      throw new Error(
        'Quality reopening was committed; the active track remains unaccepted. Resume it without --reopen-quality.',
        { cause: error }
      );
    }
    try {
      if (moved) {
        await rename(withinRoot(root, relative), withinRoot(root, archived));
      }
      await rm(withinRoot(root, historyRootExisted ? `${archived}/${history}` : historyRoot), {
        recursive: true,
        force: true,
      });
      await rm(`${metadataPath}.${process.pid}.tmp`, { force: true });
      await rm(`${capabilityPath}.${process.pid}.tmp`, { force: true });
      for (const [filename, bytes] of originals) {
        await writeFile(withinRoot(root, `${archived}/${filename}`), bytes);
      }
      await writeFile(registryPath, registryBytes);
      await writeFile(indexPath, indexBytes);
      // Restore acceptance last, only after the original track and index are restored.
      await writeFile(capabilityPath, capabilityBytes);
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        'Quality reopening failed and rollback was incomplete; inspect the preserved track before resuming.'
      );
    }
    throw error;
  }
}

function stageInstructions(
  name: string,
  stage: SynthesisStage,
  track: string,
  topology: string,
  kind: QualificationKind
): string {
  const prefix = `packages/mermaid/src/diagrams/${name}`;
  const operation =
    kind === 'existing-production'
      ? 'Preserve the existing production syntax and registration, supported semantics, public compatibility and documentation. Improve and qualify the existing implementation; do not replace it with an illustrative or simplified diagram. Retain the current detector/configuration identities and every existing acceptance test.'
      : 'Create complete, typed production source.';
  const common = `${operation} Target Mermaid source at ${prefix}. Never change harness scripts, acceptance thresholds or unrelated diagrams. Return full UTF-8 file contents and SHA256 preconditions, not patches. Production parsing must use diagrams/common/parser/runChevrotainParse.ts and enrich lexical/syntax failures with finite positive line and column fields. Keep all model and metadata state inside DB instances; commonDb helpers are globally stateful and must not become instance storage. A createDiagramDefinition factory must bind a parser, renderer and DB to the same instance. Seven responsibilities can require twelve source files. Validation manifests must import the real production parser and DB. Set grammar.cases >=1000, maxParseMs <=15, timeoutMs <=120000; never lower thresholds. Add real Vitest *.spec.ts tests inside the diagram folder. Add positive and negative semantics checks independent of production parse output. Track ${track}; topology ${topology}.`;
  if (stage === 'grammar') {
    const integration =
      kind === 'existing-production'
        ? ` Bind the instance factories atomically in the existing ${name}Diagram.ts, retaining its renderer import, and adapt the existing native *.spec.ts tests in this diagram to the factory API while retaining their acceptance assertions. Preserve renderer implementation and shared registration during grammar qualification.`
        : '';
    return `${common}\nCreate parser/${name}.tokens.ts, .lexer.ts, .parser.ts, .visitor.ts, ${name}ModelBuilder.ts, ${name}.chevrotain.ts, plus ${name}Types.ts, ${name}Db.ts, validation/adapter.ts and validation/manifest.json. The adapter must implement the supplied GrammarAdapter contract, support all seven mandatory coverage cases and serialize snapshots. Manifest adapter paths are repository relative. Import harness types/fast-check through the installed skill package where needed. Use CstParser constructor self-analysis exactly once and no skipped validations. Parser, DB and adapter code must not import D3 or rendering code. Use a lexical and syntactic invalid case. Expose snapshot() as plain JSON including all accessibility metadata.${integration}`;
  }
  if (stage === 'layout') {
    const ownedShapes =
      kind === 'existing-production' ? existingProductionRenderingFiles(name) : [];
    const sharedOwnership = ownedShapes.length
      ? ` This production profile also owns exactly these native shape helpers and tests: ${ownedShapes.join(', ')}. Preserve every native shape variant and acceptance assertion. Repair real glyph intersection in its owning helper; do not use an invisible layout rectangle as measured geometry or edge attachment.`
      : '';
    return `${common}${sharedOwnership}\nCreate ${name}Renderer.ts, styles.ts, ${name}Diagram.ts and ${name}Detector.ts. Use D3/classic and Rough.js/handDrawn through live helpers, theme-only colours, measured text and setupViewPortForSVG. Wire only the new detector import/registration in packages/mermaid/src/diagram-api/diagram-orchestration.ts and only this diagram's config in packages/mermaid/src/schemas/config.schema.yaml. Name the diagram's schema definition <PascalName>Config or <PascalName>DiagramConfig, and use a $ref to that definition. If its configuration needs base or nested defaults, append only '${name}' to MERMAID_CONFIG_DIAGRAM_KEYS in .build/jsonSchema.ts; preserve every other key and all default-generation logic. This optional third wiring edit is narrowly allowed for the live Mermaid defaults registry. No runtime imports from other diagram folders. Emit data-node-id on each node, data-source/data-target on each edge and a stable containing shape for labels. Update validation/manifest.json browser fixtures for ordinary, long-label and Unicode diagrams, with minimum node/label counts >=1 and expected nonzero edges for directed graphs. Include accTitle/accDescr in rendered examples; accessible SVG role must be graphics-document. Do not put telemetry in product UI. Existing wiring must be preserved except the scoped detector, configuration and default-key additions.`;
  }
  return `${common}\nHarden the production code against gate diagnostics. Add packages/mermaid/src/docs/syntax/${name}.md with syntax, examples, accessibility and limitations, and .changeset/conductor-${name}.md with a mermaid minor changeset. Follow the existing packages/mermaid/src/docs/.vitepress/betaDiagrams.ts registry and betaDiagrams.spec.ts contract: beta syntax pages require the canonical fenced warning, with an opening \`\`\`warning fence, a line stating the diagram is in beta and describing the caveat, and a closing \`\`\` fence. Preserve the beta registry and its tests. Add browser.securityInputs containing syntactically valid label payloads for <img src=x onerror=alert(1)>, javascript:, and __proto__. At least one adversarial source must render safely in each strict/loose level. Keep the bundle and browser module paths set by the orchestrator. All eight look/theme cells, contrast, axe, geometry, prototype safety and measured bundle growth must pass. Rendering must not silently claim unsupported transforms, clips or contrast backgrounds were measured.`;
}

async function manifestFor(
  root: string,
  name: string,
  runtime: string,
  includeBrowser: boolean
): Promise<string> {
  const filename = `packages/mermaid/src/diagrams/${name}/validation/manifest.json`;
  const manifest = await jsonFile<Record<string, unknown>>(
    await existingWithinRoot(root, filename)
  );
  if (manifest.schemaVersion !== 1 || manifest.diagramId !== name) {
    throw new Error('Manifest id/schema does not match the active diagram.');
  }
  const grammar = manifest.grammar as
    | {
        adapter?: unknown;
        cases?: number;
        maxParseMs?: number;
        timeoutMs?: number;
      }
    | undefined;
  if (
    !grammar ||
    grammar.adapter !== `packages/mermaid/src/diagrams/${name}/validation/adapter.ts`
  ) {
    throw new Error('Manifest must point to the production adapter for this diagram.');
  }
  if (
    (grammar.cases ?? 1000) < 1000 ||
    (grammar.maxParseMs ?? 15) > 15 ||
    (grammar.maxParseMs ?? 15) <= 0 ||
    (grammar.timeoutMs ?? 60000) > 120000
  ) {
    throw new Error('Grammar acceptance thresholds cannot be weakened.');
  }
  if (includeBrowser) {
    const browser = manifest.browser as
      | {
          module?: string;
          fixtures?: { minNodes?: number; minLabels?: number }[];
        }
      | undefined;
    if (!browser || !Array.isArray(browser.fixtures) || browser.fixtures.length < 3) {
      throw new Error('At least three browser fixtures are required.');
    }
    if (
      browser.fixtures.some(
        (fixture) => (fixture.minNodes ?? 1) < 1 || (fixture.minLabels ?? 1) < 1
      )
    ) {
      throw new Error('Browser fixtures must measure nodes and labels.');
    }
    const snapshot = await jsonFile<{ entry: string }>(
      withinRoot(root, `${runtime}/candidate/bundle-snapshot.json`)
    );
    browser.module = snapshot.entry;
    manifest.bundle = {
      baseline: `${runtime}/baseline/bundle-snapshot.json`,
      candidate: `${runtime}/candidate/bundle-snapshot.json`,
      diagramModule: `packages/mermaid/src/diagrams/${name}/${name}Diagram.ts`,
      detectorModule: `packages/mermaid/src/diagrams/${name}/${name}Detector.ts`,
      maxAddedBytes: 500,
    };
    const destination = withinRoot(root, filename);
    await writeFile(
      destination,
      await format(JSON.stringify(manifest), {
        ...(await resolveConfig(destination)),
        filepath: destination,
      })
    );
  }
  return filename;
}

export interface OrchestrateOptions {
  root: string;
  name: string;
  spec: string;
  topology?: string;
  resume?: string;
  reopenQuality?: string;
  seed?: number;
  adoptExisting?: boolean;
  requalifyExisting?: boolean;
}

export async function orchestrate(options: OrchestrateOptions): Promise<{
  status: string;
  track: string;
  commits: Metadata['commits'];
  blocker?: string;
}> {
  const root = path.resolve(options.root);
  if (options.adoptExisting && options.requalifyExisting) {
    throw new Error('--adopt-existing and --requalify-existing are mutually exclusive modes.');
  }
  if (options.reopenQuality !== undefined) {
    if (!options.resume) {
      throw new Error('--reopen-quality requires --resume with the original archived track id.');
    }
    if (
      typeof options.reopenQuality !== 'string' ||
      !options.reopenQuality.trim() ||
      [...options.reopenQuality].length > 2000
    ) {
      throw new Error(
        'The quality reopening reason must contain non-whitespace text and at most 2000 Unicode code points.'
      );
    }
  }
  const created = new Date();
  const id = options.resume ?? trackId(options.name, options.spec, created);
  trackId(options.name, options.spec, created);
  if (!/^diagram_[\d_a-z-]+$/.test(id)) {
    throw new Error('Invalid resume track id.');
  }
  let relative = `conductor/tracks/${id}`;
  const runtime = `conductor/.runtime/${id}`;
  const lock = withinRoot(root, '.conductor-lock');
  const status = await dirtyFiles(root);
  if (status.length && !options.resume) {
    throw new Error(
      'Commit or preserve the current worktree changes before running orchestration; unrelated work must not be included in automatic phase commits.'
    );
  }
  const pkg = await jsonFile<{ name?: string }>(
    await existingWithinRoot(root, 'packages/mermaid/package.json')
  );
  if (pkg.name !== 'mermaid') {
    throw new Error('The target must be the Mermaid monorepo.');
  }
  if (!options.resume && (options.adoptExisting || options.requalifyExisting)) {
    await existingWithinRoot(root, `packages/mermaid/src/diagrams/${options.name}`);
    await mustRun(
      'git',
      ['ls-files', '--error-unmatch', `packages/mermaid/src/diagrams/${options.name}`],
      root
    );
    if (options.requalifyExisting) {
      const prefix = `packages/mermaid/src/diagrams/${options.name}`;
      const required = [
        ...['Db', 'Types', 'Diagram', 'Detector', 'Renderer'].map(
          (suffix) => `${prefix}/${options.name}${suffix}.ts`
        ),
        `${prefix}/styles.ts`,
        ...['tokens', 'lexer', 'parser', 'visitor', 'chevrotain'].map(
          (suffix) => `${prefix}/parser/${options.name}.${suffix}.ts`
        ),
        `${prefix}/parser/${options.name}ModelBuilder.ts`,
        'packages/mermaid/src/diagram-api/diagram-orchestration.ts',
      ];
      for (const filename of required) {
        const bytes = await readFile(await existingWithinRoot(root, filename), 'utf8');
        if (!bytes.trim()) {
          throw new Error(`Existing production source is empty: ${filename}`);
        }
        await mustRun('git', ['ls-files', '--error-unmatch', '--', filename], root);
      }
      const registry = required.at(-1)!;
      const source = await readFile(withinRoot(root, registry), 'utf8');
      preserveExistingWiring(options.name, registry, source, source);
    } else {
      for (const suffix of ['Diagram', 'Detector', 'Renderer']) {
        const candidatePath = `packages/mermaid/src/diagrams/${options.name}/${options.name}${suffix}.ts`;
        try {
          await existingWithinRoot(root, candidatePath);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            continue;
          }
          throw new Error(
            `Adoption pre-check could not verify ${candidatePath}: ${error instanceof Error ? error.message : String(error)}`,
            { cause: error }
          );
        }
        throw new Error(
          'Adoption requires unregistered grammar so the baseline excludes the new diagram.'
        );
      }
    }
    for (const directory of ['conductor/tracks', 'conductor/tracks/archive']) {
      const entries = await readdir(withinRoot(root, directory), { withFileTypes: true }).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT') {
            return [];
          }
          throw error;
        }
      );
      if (
        entries.some(
          (entry) => entry.isDirectory() && entry.name.startsWith(`diagram_${options.name}_`)
        )
      ) {
        throw new Error(
          'Resume the existing track for this diagram; qualification cannot create a competing track.'
        );
      }
    }
  } else if (!options.resume) {
    try {
      await existingWithinRoot(root, `packages/mermaid/src/diagrams/${options.name}`);
      throw new Error(
        'A diagram with this id already exists; use its existing track rather than creating a competing track.'
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
  for (const filename of [
    'conductor/index.md',
    'conductor/tech-stack.md',
    'conductor/workflow.md',
    'conductor/tracks.md',
  ]) {
    await existingWithinRoot(root, filename);
  }
  const resumeMetadata =
    options.resume && options.reopenQuality === undefined
      ? await jsonFile<Metadata>(withinRoot(root, `${relative}/metadata.json`))
      : undefined;
  if (resumeMetadata) {
    await validateQualificationIdentity(root, resumeMetadata, options);
  }
  await mkdir(lock);
  await writeJson(path.join(lock, 'owner.json'), {
    pid: process.pid,
    track: id,
    startedAt: created.toISOString(),
  });
  let metadata: Metadata | undefined;
  try {
    if (options.reopenQuality !== undefined) {
      metadata = await reopenQuality(root, relative, id, options);
    } else if (options.resume) {
      metadata = resumeMetadata!;
      if (
        metadata.diagramId !== options.name ||
        metadata.specificationHash !== sha256(options.spec)
      ) {
        throw new Error('Resume requires the original diagram name and exact specification.');
      }
      await validateResumeChanges(
        root,
        options.name,
        metadata.pendingChanges,
        qualificationKind(metadata) === 'existing-production'
      );
      if (metadata.status === 'completed') {
        return {
          status: 'completed',
          track: relative,
          commits: metadata.commits,
        };
      }
    } else {
      await mkdir(withinRoot(root, 'conductor/tracks'), { recursive: true });
      await mkdir(withinRoot(root, relative));
      metadata = {
        track_id: id,
        type: 'feature',
        status: 'new',
        created_at: created.toISOString(),
        updated_at: created.toISOString(),
        description: options.spec,
        diagramId: options.name,
        specificationHash: sha256(options.spec),
        qualificationKind: options.requalifyExisting
          ? 'existing-production'
          : options.adoptExisting
            ? 'adopted-grammar'
            : 'new-diagram',
        baselineSource: await mustRun('git', ['rev-parse', 'HEAD'], root),
        phases: {
          context: 'pending',
          grammar: 'pending',
          layout: 'pending',
          quality: 'pending',
        },
        commits: [],
        attempts: {},
        ...(options.adoptExisting
          ? { adoptedSource: await mustRun('git', ['rev-parse', 'HEAD'], root) }
          : {}),
      };
      await writeFile(
        withinRoot(root, `${relative}/spec.md`),
        `# ${options.name}\n\n${options.spec}\n\n## Acceptance\n\nAll four phases must pass the repository's fixed Conductor gates; maximum five synthesis attempts per phase. A missing provider or unavailable gate is a blocker, never a pass.\n`,
        'utf8'
      );
      await writeFile(
        withinRoot(root, `${relative}/index.md`),
        `# ${options.name}\n\n- [Specification](./spec.md)\n- [Plan](./plan.md)\n- [Metadata](./metadata.json)\n- [Scoped context](./context-slice.json)\n- [Gate results](./gate-report.json)\n`,
        'utf8'
      );
      await writeJson(withinRoot(root, `${relative}/gate-report.json`), {
        schemaVersion: 1,
        reports: [],
      });
      await syncTrack(root, relative, metadata);
    }
    const gateOptions = { root, seed: options.seed ?? 20261118 };
    if (metadata.phases.context !== 'completed') {
      metadata.status = 'in_progress';
      metadata.phases.context = 'in_progress';
      await syncTrack(root, relative, metadata);
      const commands: GateCommand[] = [
        {
          gate: 'extract-ast-contracts',
          script: 'extract-ast-contracts.ts',
          args: [],
        },
        {
          gate: 'route-exemplar',
          script: 'route-exemplar.ts',
          args: [
            '--name',
            options.name,
            '--spec',
            options.spec,
            '--track',
            relative,
            ...(options.topology ? ['--topology', options.topology] : []),
          ],
        },
        {
          gate: 'capture-baseline',
          script: 'capture-mermaid-bundle.ts',
          args: ['--out', `${runtime}/baseline`],
        },
      ];
      const reports = await runGateSequence(gateOptions, commands, `${relative}/gate-report.json`);
      if (!completeGateSequence(reports, commands)) {
        throw new Error(
          'Context or unmodified bundle baseline gate failed; inspect gate-report.json.'
        );
      }
      metadata.phases.context = 'completed';
      await syncTrack(root, relative, metadata);
      metadata.commits.push({
        phase: 'context',
        commit: await commit(
          root,
          [relative, 'conductor/tracks.md', 'conductor/ast-contracts.json'],
          `conductor(${id}): verify context and baseline`
        ),
      });
      await syncTrack(root, relative, metadata);
      await commit(
        root,
        [relative, 'conductor/tracks.md'],
        `conductor(${id}): record context receipt`
      );
    }
    const baseline = await jsonFile<{
      outputs: Record<string, { sha256: string; bytes: number }>;
      build?: { sourceRevision?: string };
    }>(await existingWithinRoot(root, `${runtime}/baseline/bundle-snapshot.json`));
    if (!baseline.outputs || Object.keys(baseline.outputs).length === 0) {
      throw new Error('Baseline bundle snapshot is empty.');
    }
    if (
      metadata.baselineSource &&
      baseline.build?.sourceRevision?.split(':')[0] !== metadata.baselineSource
    ) {
      throw new Error('Baseline bundle does not identify the immutable baseline source commit.');
    }
    for (const [filename, record] of Object.entries(baseline.outputs)) {
      const bytes = await readFile(await existingWithinRoot(root, filename));
      if (bytes.length !== record.bytes || sha256(bytes) !== record.sha256) {
        throw new Error(`Baseline artifact changed: ${filename}`);
      }
    }
    const lib = path.join(path.dirname(fileURLToPath(import.meta.url)), 'lib');
    const contracts = {
      grammar: await readFile(path.join(lib, 'grammar-contracts.ts'), 'utf8'),
      browser: await readFile(path.join(lib, 'browser-contracts.ts'), 'utf8'),
    };
    for (const stage of ['grammar', 'layout', 'quality'] as const) {
      if (metadata.phases[stage] === 'completed') {
        continue;
      }
      const refreshCommands: GateCommand[] = [
        {
          gate: 'extract-ast-contracts',
          script: 'extract-ast-contracts.ts',
          args: [],
        },
        {
          gate: 'route-exemplar',
          script: 'route-exemplar.ts',
          args: [
            '--name',
            options.name,
            '--spec',
            options.spec,
            '--track',
            relative,
            ...(options.topology ? ['--topology', options.topology] : []),
          ],
        },
      ];
      metadata.status = 'in_progress';
      metadata.phases[stage] = 'in_progress';
      delete metadata.blocker;
      await syncTrack(root, relative, metadata);
      let diagnostics: unknown[] =
        stage === 'quality' && metadata.qualityReopen
          ? [{ code: 'QUALITY_REOPEN', message: metadata.qualityReopen.reason }]
          : [];
      let verified = false;
      const changed = new Set<string>((metadata.pendingChanges ?? []).map((file) => file.path));
      for (let attempt = (metadata.attempts[stage] ?? 0) + 1; attempt <= 5; attempt++) {
        // A failed proposal may change generated configuration or other context inputs.
        // Rebuild its live slice before constructing the next request or checking a saved one.
        const refreshed = await runGateSequence(
          gateOptions,
          refreshCommands,
          `${relative}/context-${stage}-${attempt}.json`
        );
        if (!completeGateSequence(refreshed, refreshCommands)) {
          throw new Error('Live context refresh failed before synthesis.');
        }
        const context = await jsonFile<ContextSlice>(
          withinRoot(root, `${relative}/context-slice.json`)
        );
        if (
          context.schemaVersion !== 1 ||
          context.diagramId !== options.name ||
          !context.stages[stage]
        ) {
          throw new Error('Stage context is missing or belongs to a different diagram.');
        }
        let request: WorkerRequest = {
          schemaVersion: 1,
          diagramId: options.name,
          stage,
          specification: options.spec,
          context: context.stages[stage],
          instructions: stageInstructions(
            options.name,
            stage,
            relative,
            context.topology,
            qualificationKind(metadata)
          ),
          contracts: stage === 'grammar' ? { grammar: contracts.grammar } : contracts,
          currentFiles: await currentStageFiles(
            root,
            options.name,
            stage,
            qualificationKind(metadata) === 'existing-production'
          ),
          diagnostics,
        };
        if (metadata.pendingProvider) {
          const pending = metadata.pendingProvider;
          request.diagnostics = pending.request.diagnostics;
          if (
            pending.attempt !== attempt ||
            JSON.stringify(request) !== JSON.stringify(pending.request)
          ) {
            throw new Error(
              'Pending provider request context/source changed; retain it and reconcile before resuming.'
            );
          }
          await validatePendingRequest(root, pending, pending.request);
          request = pending.request;
        }
        metadata.attempts[stage] = attempt;
        await syncTrack(root, relative, metadata);
        try {
          const response = await invokeWorker(
            request,
            root,
            `${relative}/provider-${stage}-${attempt}`
          );
          delete metadata.pendingProvider;
          for (const filename of await applyProposal(
            root,
            options.name,
            stage,
            response,
            qualificationKind(metadata) === 'existing-production'
          )) {
            changed.add(filename);
          }
          await requireCompleteDiagram(root, options.name, stage !== 'grammar');
          const manifest = await manifestFor(root, options.name, runtime, false);
          const args = ['--manifest', manifest];
          const gates: GateCommand[] = [
            {
              gate: 'ast',
              script: 'lint-diagram-ast.ts',
              args: ['--name', options.name],
            },
            { gate: 'grammar', script: 'verify-grammar.ts', args },
            {
              gate: 'fuzz',
              script: 'fuzz-grammar.ts',
              args: [...args, '--seed', String(gateOptions.seed)],
            },
            { gate: 'isolation', script: 'verify-db-isolation.ts', args },
          ];
          if (stage !== 'grammar') {
            gates.push({
              gate: 'config-types',
              args: ['--filter', 'mermaid', 'types:build-config'],
            });
          }
          gates.push({
            gate: 'diagram-tests',
            args: [
              'exec',
              'vitest',
              'run',
              `packages/mermaid/src/diagrams/${options.name}`,
              ...(stage !== 'grammar' && qualificationKind(metadata) === 'existing-production'
                ? existingProductionRenderingFiles(options.name).filter((filename) =>
                    filename.endsWith('.spec.ts')
                  )
                : []),
              ...(stage === 'quality'
                ? ['packages/mermaid/src/docs/.vitepress/betaDiagrams.spec.ts']
                : []),
            ],
          });
          if (stage !== 'grammar') {
            gates.push(
              { gate: 'native-build', args: ['build'] },
              { gate: 'repository-types', args: ['test:check:tsc'] },
              {
                gate: 'candidate-build',
                script: 'capture-mermaid-bundle.ts',
                args: ['--out', `${runtime}/candidate`],
              }
            );
          }
          let reports = await runGateSequence(gateOptions, gates, `${relative}/gate-report.json`);
          let requiredGates = gates;
          if (completeGateSequence(reports, gates) && stage !== 'grammar') {
            await manifestFor(root, options.name, runtime, true);
            const browserGates: GateCommand[] = [
              { gate: 'geometry', script: 'verify-svg-geometry.ts', args },
            ];
            if (stage === 'quality') {
              browserGates.push({
                gate: 'quality',
                script: 'verify-quality-matrix.ts',
                args,
              });
            }
            const browserReports = await runGateSequence(
              gateOptions,
              browserGates,
              `${relative}/browser-gates.json`
            );
            reports = [...reports, ...browserReports];
            requiredGates = [...gates, ...browserGates];
          }
          await writeJson(withinRoot(root, `${relative}/attempt-${stage}-${attempt}.json`), {
            schemaVersion: 1,
            summary: response.summary,
            provider: response.invocation,
            reports,
          });
          await writeJson(withinRoot(root, `${relative}/gate-report.json`), {
            schemaVersion: 1,
            phase: stage,
            attempt,
            reports,
          });
          diagnostics = reports.filter((report) => report.status !== 'pass');
          if (completeGateSequence(reports, requiredGates)) {
            if (stage === 'quality') {
              await existingWithinRoot(root, `packages/mermaid/src/docs/syntax/${options.name}.md`);
              await existingWithinRoot(root, `.changeset/conductor-${options.name}.md`);
            }
            verified = true;
            break;
          }
        } catch (error) {
          if (error instanceof WorkerAwaitingProvider) {
            metadata.attempts[stage] = attempt - 1;
            metadata.pendingProvider = {
              request,
              requestPath: error.requestPath,
              requestSha256: error.requestSha256,
              attempt,
            };
            throw error;
          }
          // The saved request was consumed by a failed response, not left waiting.
          // Keep its immutable protocol evidence and let the bounded next attempt repair it.
          delete metadata.pendingProvider;
          const message = error instanceof Error ? error.message : String(error);
          diagnostics = [{ code: 'STAGE_FAILURE', message }];
          await writeJson(withinRoot(root, `${relative}/attempt-${stage}-${attempt}.json`), {
            schemaVersion: 1,
            status: 'blocked',
            diagnostics,
          });
          if (message.includes('No synthesis provider')) {
            metadata.attempts[stage] = attempt - 1;
            throw error;
          }
          if (message.includes('HTTP 4') || message.includes('HTTP 5')) {
            throw error;
          }
        }
      }
      if (!verified) {
        throw new Error(
          `${stage} exhausted five repair attempts; ${JSON.stringify(diagnostics).slice(0, 1000)}`
        );
      }
      metadata.phases[stage] = 'completed';
      await syncTrack(root, relative, metadata);
      const generatedConfig = stage === 'grammar' ? [] : ['packages/mermaid/src/config.type.ts'];
      metadata.commits.push({
        phase: stage,
        commit: await commit(
          root,
          [
            relative,
            'conductor/tracks.md',
            'conductor/ast-contracts.json',
            `packages/mermaid/src/diagrams/${options.name}`,
            ...changed,
            ...generatedConfig,
          ],
          `conductor(${id}): verify ${stage}`
        ),
      });
      delete metadata.pendingChanges;
      await syncTrack(root, relative, metadata);
      await commit(
        root,
        [relative, 'conductor/tracks.md'],
        `conductor(${id}): record ${stage} receipt`
      );
    }
    metadata.status = 'completed';
    const refresh = await runGateSequence(
      gateOptions,
      [{ gate: 'refresh-ast', script: 'extract-ast-contracts.ts', args: [] }],
      `${relative}/final-context.json`
    );
    if (
      !completeGateSequence(refresh, [
        { gate: 'refresh-ast', script: 'extract-ast-contracts.ts', args: [] },
      ])
    ) {
      throw new Error('Final AST refresh failed.');
    }
    await syncTrack(root, relative, metadata);
    const archived = `conductor/tracks/archive/${id}`;
    await mkdir(withinRoot(root, 'conductor/tracks/archive'), {
      recursive: true,
    });
    await rename(withinRoot(root, relative), withinRoot(root, archived));
    const old = relative;
    relative = archived;
    await syncTrack(root, relative, metadata);
    await recordCapability(root, relative, metadata);
    metadata.commits.push({
      phase: 'archive',
      commit: await commit(
        root,
        [
          old,
          relative,
          'conductor/tracks.md',
          'conductor/ast-contracts.json',
          'conductor/capabilities.json',
        ],
        `conductor(${id}): archive verified diagram`
      ),
    });
    await syncTrack(root, relative, metadata);
    await recordCapability(root, relative, metadata);
    await commit(
      root,
      [relative, 'conductor/tracks.md', 'conductor/capabilities.json'],
      `conductor(${id}): record archive receipt`
    );
    return { status: 'completed', track: relative, commits: metadata.commits };
  } catch (error) {
    const blocker = error instanceof Error ? error.message : String(error);
    if (!metadata) {
      throw error;
    }
    metadata.status = error instanceof WorkerAwaitingProvider ? 'awaiting_provider' : 'blocked';
    metadata.blocker = blocker;
    for (const phase of Object.keys(metadata.phases) as Phase[]) {
      if (
        metadata.phases[phase] === 'in_progress' ||
        (metadata.phases[phase] === 'completed' &&
          !metadata.commits.some((receipt) => receipt.phase === phase))
      ) {
        metadata.phases[phase] =
          error instanceof WorkerAwaitingProvider ? 'awaiting_provider' : 'blocked';
      }
    }
    if (metadata.qualityReopen) {
      // A failed archive commit can leave staged renames that stop ordinary
      // blocker bookkeeping. Withdraw acceptance in both the worktree and index first.
      const capabilityPath = withinRoot(root, 'conductor/capabilities.json');
      const capabilities = await jsonFile<{ diagrams: Record<string, unknown> }>(capabilityPath);
      delete capabilities.diagrams[metadata.diagramId];
      await writeJson(capabilityPath, capabilities);
      await syncTrack(root, relative, metadata);
      await mustRun(
        'git',
        [
          'add',
          '--',
          `${relative}/metadata.json`,
          `${relative}/plan.md`,
          'conductor/tracks.md',
          'conductor/capabilities.json',
        ],
        root
      );
    }
    metadata.pendingChanges = [];
    for (const filename of await dirtyFiles(root)) {
      if (filename === 'conductor/tracks.md' || filename.startsWith(`${relative}/`)) {
        continue;
      }
      if (
        ![
          'conductor/ast-contracts.json',
          'conductor/capabilities.json',
          'packages/mermaid/src/config.type.ts',
        ].includes(filename)
      ) {
        assertAllowedPath(
          options.name,
          'quality',
          filename,
          qualificationKind(metadata) === 'existing-production'
        );
      }
      let digest: string | null = null;
      try {
        digest = sha256(await readFile(await existingWithinRoot(root, filename)));
      } catch (failure) {
        if ((failure as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw failure;
        }
      }
      metadata.pendingChanges.push({ path: filename, sha256: digest });
    }
    await syncTrack(root, relative, metadata);
    await writeJson(withinRoot(root, `${relative}/blocker.json`), {
      schemaVersion: 1,
      at: new Date().toISOString(),
      message: blocker,
    });
    await commit(
      root,
      [
        relative,
        'conductor/tracks.md',
        ...(metadata.qualityReopen ? ['conductor/capabilities.json'] : []),
      ],
      `conductor(${id}): record blocked execution`
    );
    return {
      status: metadata.status,
      track: relative,
      commits: metadata.commits,
      blocker,
    };
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}

if (isMain(import.meta.url)) {
  const args = argumentsFor({
    name: { type: 'string' },
    spec: { type: 'string' },
    topology: { type: 'string' },
    resume: { type: 'string' },
    'reopen-quality': { type: 'string' },
    'adopt-existing': { type: 'boolean' },
    'requalify-existing': { type: 'boolean' },
  });
  if (typeof args.name !== 'string' || typeof args.spec !== 'string') {
    throw new Error('--name and --spec are required.');
  }
  const base = optionsFrom(args);
  try {
    const result = await orchestrate({
      root: base.root,
      seed: base.seed,
      name: args.name,
      spec: args.spec,
      topology: typeof args.topology === 'string' ? args.topology : undefined,
      resume: typeof args.resume === 'string' ? args.resume : undefined,
      reopenQuality:
        typeof args['reopen-quality'] === 'string' ? args['reopen-quality'] : undefined,
      adoptExisting: args['adopt-existing'] === true,
      requalifyExisting: args['requalify-existing'] === true,
    });
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exitCode =
      result.status === 'completed' ? 0 : result.status === 'awaiting_provider' ? 75 : 2;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 2;
  }
}
