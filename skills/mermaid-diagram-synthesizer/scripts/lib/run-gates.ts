import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { executeGate, existingWithinRoot, withinRoot, writeJson } from './gate.js';
import type { GateOptions, GateReport } from './gate.js';
import { command } from './process.js';

const scriptsDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tsxLoader = import.meta.resolve('tsx');
const reportNames: Record<string, string> = {
  'extract-ast-contracts.ts': 'context-contracts',
  'route-exemplar.ts': 'context-exemplar',
  'capture-mermaid-bundle.ts': 'capture-mermaid-bundle',
  'lint-diagram-ast.ts': 'diagram-ast',
  'verify-grammar.ts': 'grammar',
  'fuzz-grammar.ts': 'fuzz',
  'verify-db-isolation.ts': 'isolation',
  'verify-svg-geometry.ts': 'svg-geometry',
  'verify-quality-matrix.ts': 'quality-matrix',
};

export interface GateCommand {
  gate: string;
  script?: string;
  args: string[];
  executable?: string;
  timeoutMs?: number;
}

export function completeGateSequence(
  reports: GateReport[],
  specifications: GateCommand[]
): boolean {
  return (
    specifications.length > 0 &&
    reports.length === specifications.length &&
    reports.every(
      (report, index) =>
        report.gate === specifications[index]?.gate &&
        report.status === 'pass' &&
        report.diagnostics.length === 0
    )
  );
}

export async function runGateCommand(
  options: GateOptions,
  specification: GateCommand
): Promise<GateReport> {
  if (specification.script && !Object.hasOwn(reportNames, specification.script)) {
    throw new Error('Unknown verification script.');
  }
  const executable = specification.script ? process.execPath : (specification.executable ?? 'pnpm');
  const args = specification.script
    ? [
        '--import',
        tsxLoader,
        path.join(scriptsDirectory, specification.script),
        '--root',
        options.root,
        ...specification.args,
      ]
    : specification.args;
  const result = await command(executable, args, options.root, specification.timeoutMs ?? 300000);
  if (specification.script) {
    let parsed: GateReport | undefined;
    try {
      parsed = JSON.parse(result.stdout) as GateReport;
    } catch {
      /* Invalid reports fail closed below. */
    }
    if (
      parsed?.schemaVersion === 1 &&
      ['pass', 'fail', 'blocked'].includes(parsed.status) &&
      Array.isArray(parsed.diagnostics) &&
      parsed.gate === reportNames[specification.script] &&
      parsed.measurements !== null &&
      typeof parsed.measurements === 'object' &&
      typeof parsed.startedAt === 'string' &&
      typeof parsed.finishedAt === 'string'
    ) {
      if (
        result.exitCode !== (parsed.status === 'pass' ? 0 : parsed.status === 'fail' ? 1 : 2) ||
        result.timedOut ||
        (parsed.status === 'pass' && parsed.diagnostics.length > 0)
      ) {
        parsed.status = 'fail';
        parsed.diagnostics.push({
          code: 'EXIT_REPORT_MISMATCH',
          message: 'Exit code or timeout disagreed with the gate report.',
        });
      }
      parsed.measurements.reportedGate = parsed.gate;
      parsed.gate = specification.gate;
      return parsed;
    }
  }
  return executeGate(specification.gate, options, (report) => {
    report.measurements = {
      exitCode: result.exitCode,
      stdout: result.stdout.slice(-16000),
      stderr: result.stderr.slice(-16000),
      timedOut: result.timedOut,
    };
    if (result.exitCode !== 0 || result.timedOut || specification.script) {
      report.diagnostics.push({
        code: 'COMMAND_FAILED',
        message: `${specification.gate} failed or did not produce its required report.`,
      });
    }
  });
}

export async function runGateSequence(
  options: GateOptions,
  commands: GateCommand[],
  destination: string
): Promise<GateReport[]> {
  const reports: GateReport[] = [];
  for (const specification of commands) {
    const report = await runGateCommand({ ...options, report: undefined }, specification);
    reports.push(report);
    await writeJson(withinRoot(options.root, destination), {
      schemaVersion: 1,
      reports,
    });
    if (report.status !== 'pass') {
      break;
    }
  }
  return reports;
}

export async function requireCompleteDiagram(
  root: string,
  name: string,
  includeRendering: boolean
): Promise<void> {
  const prefix = `packages/mermaid/src/diagrams/${name}`;
  const files = [
    `parser/${name}.tokens.ts`,
    `parser/${name}.lexer.ts`,
    `parser/${name}.parser.ts`,
    `parser/${name}.visitor.ts`,
    `parser/${name}ModelBuilder.ts`,
    `parser/${name}.chevrotain.ts`,
    `${name}Types.ts`,
    `${name}Db.ts`,
    `validation/adapter.ts`,
    'validation/manifest.json',
  ];
  if (includeRendering) {
    files.push(`${name}Renderer.ts`, 'styles.ts', `${name}Diagram.ts`, `${name}Detector.ts`);
  }
  for (const filename of files) {
    const text = await readFile(await existingWithinRoot(root, `${prefix}/${filename}`), 'utf8');
    if (!text.trim()) {
      throw new Error(`Empty required diagram file: ${filename}`);
    }
  }
}
