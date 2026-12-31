import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { Node, type Statement } from 'ts-morph';
import {
  argumentsFor,
  executeGate,
  isMain,
  optionsFrom,
  printReport,
  safeOutputWithinRoot,
  writeJson,
  existingWithinRoot,
  type GateOptions,
} from './lib/gate.js';
import { validateContractSnapshot } from './lib/contract-integrity.js';
import {
  createProject,
  readSource,
  sha256,
  walkFiles,
  type ContractArtifact,
  type ContractRecord,
  type SourceSlice,
} from './lib/context.js';

export const topologyExemplars = {
  DirectedGraph: 'usecase',
  ProportionalChart: 'pie',
  SequentialGrid: 'timeline',
  NestedHierarchy: 'treemap',
} as const;
export type Topology = keyof typeof topologyExemplars;

interface ExemplarFile extends SourceSlice {
  selection: 'complete' | 'ast-declarations-and-signatures';
  omittedBodies: string[];
}

export interface ContextSlice {
  schemaVersion: 1;
  diagramId: string;
  topology: Topology;
  spec: string;
  sourceRevision: string | null;
  contracts: { artifact: string; sha256: string };
  stages: {
    grammar: {
      contracts: ContractRecord[];
      styleguides: SourceSlice[];
      files: SourceSlice[];
    };
    layout: {
      contracts: ContractRecord[];
      styleguides: SourceSlice[];
      exemplar: { id: string; files: ExemplarFile[] };
    };
    quality: { contracts: ContractRecord[]; styleguides: SourceSlice[] };
  };
  provenance: {
    extractedAt: string;
    classification: 'explicit' | 'keyword-rule';
    rule?: string;
  };
}

export function classifyTopology(
  spec: string,
  explicit?: string
): { topology: Topology; rule?: string } {
  if (explicit) {
    if (!(explicit in topologyExemplars)) {
      throw new Error(
        `Unknown topology ${explicit}. Use ${Object.keys(topologyExemplars).join(', ')}.`
      );
    }
    return { topology: explicit as Topology };
  }
  const rules: [Topology, RegExp][] = [
    ['NestedHierarchy', /\b(tree|treemap|nested|hierarchy|hierarchical|parent[ -]child)\b/i],
    [
      'ProportionalChart',
      /\b(pie|donut|doughnut|proportion|proportional|percentage|share[ds]?)\b/i,
    ],
    [
      'SequentialGrid',
      /\b(timeline|sequence|sequential|calendar|swimlane|schedule|grid|rows?|columns?|chronological|milestones?)\b/i,
    ],
    [
      'DirectedGraph',
      /\b(graph|network|dependency|dependencies|nodes?|edges?|flow|directed|use[ -]?case)\b/i,
    ],
  ];
  const matches = rules.filter(([, expression]) => expression.test(spec));
  if (matches.length !== 1) {
    throw new Error(
      matches.length === 0
        ? 'The specification has no unambiguous topology keyword. Supply --topology explicitly.'
        : `The specification matches multiple topology rules (${matches.map(([name]) => name).join(', ')}). Supply --topology explicitly.`
    );
  }
  const match = matches[0];
  if (!match) {
    throw new Error('Topology classification did not produce a match.');
  }
  return { topology: match[0], rule: match[1].source };
}

function compactStatement(statement: Statement): {
  text: string;
  omittedBodies: string[];
} {
  if (statement.getText().length <= 9000) {
    return { text: statement.getText(), omittedBodies: [] };
  }
  if (Node.isFunctionDeclaration(statement)) {
    const body = statement.getBody();
    if (body) {
      return {
        text:
          statement
            .getText()
            .slice(0, body.getStart() - statement.getStart())
            .trimEnd() + ';',
        omittedBodies: [statement.getName() ?? 'anonymous'],
      };
    }
  }
  if (Node.isVariableStatement(statement)) {
    const declarations = statement.getDeclarations();
    const texts = declarations.map((declaration) => {
      const initializer = declaration.getInitializer();
      if (
        initializer &&
        (Node.isArrowFunction(initializer) || Node.isFunctionExpression(initializer))
      ) {
        return `declare const ${declaration.getName()}: (${initializer
          .getParameters()
          .map((parameter) => parameter.getText())
          .join(', ')}) => ${initializer.getReturnType().getText(initializer)};`;
      }
      return `declare const ${declaration.getName()}: ${declaration.getType().getText(declaration)};`;
    });
    return {
      text: texts.join('\n'),
      omittedBodies: declarations.map((declaration) => declaration.getName()),
    };
  }
  return { text: '', omittedBodies: [statement.getKindName()] };
}

async function exemplarSlice(root: string, relative: string): Promise<ExemplarFile> {
  const source = await readSource(root, relative);
  if (source.text.length <= 22000) {
    return { ...source, selection: 'complete', omittedBodies: [] };
  }
  const project = createProject();
  const parsed = project.createSourceFile(`exemplar${path.extname(relative)}`, source.text);
  const pieces = parsed.getStatements().map(compactStatement);
  return {
    ...source,
    text: pieces
      .map((piece) => piece.text)
      .filter(Boolean)
      .join('\n\n'),
    selection: 'ast-declarations-and-signatures',
    omittedBodies: pieces.flatMap((piece) => piece.omittedBodies),
  };
}

export async function createContextSlice(
  root: string,
  name: string,
  spec: string,
  explicit?: string
): Promise<ContextSlice> {
  if (!/^[a-z][\d_a-z-]{0,47}$/.test(name)) {
    throw new Error('Diagram name must match ^[a-z][a-z0-9_-]{0,47}$.');
  }
  if (!spec.trim()) {
    throw new Error('The diagram specification is empty.');
  }
  const classified = classifyTopology(spec, explicit);
  const contractsPath = 'conductor/ast-contracts.json';
  const contractText = await readFile(await existingWithinRoot(root, contractsPath), 'utf8');
  const artifact = JSON.parse(contractText) as ContractArtifact;
  await validateContractSnapshot(root, artifact);
  const exemplar = topologyExemplars[classified.topology];
  const candidates = await walkFiles(root, `packages/mermaid/src/diagrams/${exemplar}`);
  const selected = candidates.filter(
    (filename) =>
      !/\.(test|spec)\./.test(filename) &&
      /(?:Renderer|renderer|styles|Styles|[Dd]iagram|definition|[Dd]etector|[Tt]ypes)\.[jt]s$/.test(
        filename
      ) &&
      !filename.includes('/parser/')
  );
  if (selected.length < 3) {
    throw new Error(
      `Exemplar ${exemplar} does not expose the required renderer, detector and diagram slices.`
    );
  }
  const exemplarFiles = await Promise.all(
    selected.slice(0, 7).map((filename) => exemplarSlice(root, filename))
  );
  const guide = (filename: string) => readSource(root, `conductor/code_styleguides/${filename}`);
  const grammarNames = new Set([
    'DiagramDefinition',
    'DiagramDB',
    'DiagramDBBase',
    'ParserDefinition',
    'runChevrotainParse',
    'setAccTitle',
    'getAccTitle',
    'setAccDescription',
    'getAccDescription',
    'setDiagramTitle',
    'getDiagramTitle',
    'clear',
  ]);
  const layoutNames = new Set([
    'DiagramDefinition',
    'DiagramDB',
    'DiagramRenderer',
    'ExternalDiagramDefinition',
    'MermaidConfig',
    'ThemeVariables',
    'setupViewPortForSVG',
  ]);
  return {
    schemaVersion: 1,
    diagramId: name,
    topology: classified.topology,
    spec,
    sourceRevision: artifact.sourceRevision,
    contracts: { artifact: contractsPath, sha256: sha256(contractText) },
    stages: {
      grammar: {
        contracts: artifact.contracts.filter((contract) => grammarNames.has(contract.name)),
        styleguides: await Promise.all([
          guide('chevrotain-parser.md'),
          guide('db-state-isolation.md'),
        ]),
        files: [
          await readSource(
            root,
            'packages/mermaid/src/diagrams/common/parser/runChevrotainParse.ts'
          ),
          await readSource(root, 'packages/mermaid/src/diagrams/common/commonDb.ts'),
        ],
      },
      layout: {
        contracts: artifact.contracts.filter((contract) => layoutNames.has(contract.name)),
        styleguides: [await guide('d3-rough-renderer.md')],
        exemplar: { id: exemplar, files: exemplarFiles },
      },
      quality: {
        contracts: artifact.contracts.filter((contract) =>
          ['MermaidConfig', 'ThemeVariables', 'ExternalDiagramDefinition'].includes(contract.name)
        ),
        styleguides: await Promise.all([
          guide('d3-rough-renderer.md'),
          guide('db-state-isolation.md'),
        ]),
      },
    },
    provenance: {
      extractedAt: new Date().toISOString(),
      classification: explicit ? 'explicit' : 'keyword-rule',
      ...(classified.rule ? { rule: classified.rule } : {}),
    },
  };
}

export async function routeExemplar(
  options: GateOptions & {
    name: string;
    spec: string;
    track: string;
    topology?: string;
  }
) {
  return executeGate('context-exemplar', options, async (report) => {
    const output = await safeOutputWithinRoot(
      options.root,
      path.join(options.track, 'context-slice.json')
    );
    const slice = await createContextSlice(
      options.root,
      options.name,
      options.spec,
      options.topology
    );
    let unchanged = false;
    try {
      const previous = JSON.parse(await readFile(output, 'utf8')) as ContextSlice;
      const timestamp = previous?.provenance?.extractedAt;
      unchanged =
        typeof timestamp === 'string' &&
        Number.isFinite(Date.parse(timestamp)) &&
        isDeepStrictEqual(previous, {
          ...slice,
          provenance: { ...slice.provenance, extractedAt: timestamp },
        });
    } catch (error) {
      if (
        !(error instanceof SyntaxError) &&
        !(error instanceof Error && 'code' in error && error.code === 'ENOENT')
      ) {
        throw error;
      }
    }
    // Build and validate the entire slice before comparing it. Only the creation
    // time may differ; changed source, contracts, guides or requests must rewrite it.
    await safeOutputWithinRoot(options.root, output);
    if (!unchanged) {
      await writeJson(output, slice);
    }
    report.measurements = {
      artifact: path.relative(options.root, output),
      topology: slice.topology,
      exemplar: slice.stages.layout.exemplar.id,
      contextBytes: Buffer.byteLength(JSON.stringify(slice)),
      files: slice.stages.layout.exemplar.files.length,
    };
  });
}

if (isMain(import.meta.url)) {
  const args: Record<string, string | boolean | undefined> = argumentsFor({
    name: { type: 'string' },
    spec: { type: 'string' },
    track: { type: 'string' },
    topology: { type: 'string' },
  });
  const options = optionsFrom(args);
  printReport(
    await routeExemplar({
      ...options,
      name: String(args.name ?? ''),
      spec: String(args.spec ?? ''),
      track: String(args.track ?? 'conductor/tracks/diagram_context'),
      topology: typeof args.topology === 'string' ? args.topology : undefined,
    })
  );
}
