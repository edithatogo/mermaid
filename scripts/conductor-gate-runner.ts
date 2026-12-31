import {
  argumentsFor,
  isMain,
  optionsFrom,
  withinRoot,
  writeJson,
} from '../skills/mermaid-diagram-synthesizer/scripts/lib/gate.js';
import { runGateSequence } from '../skills/mermaid-diagram-synthesizer/scripts/lib/run-gates.js';

if (isMain(import.meta.url)) {
  const values = argumentsFor({
    name: { type: 'string' },
    phase: { type: 'string', default: 'all' },
  });
  const options = optionsFrom(values);
  if (typeof values.name !== 'string' || !/^[a-z][\d_a-z-]{1,39}$/.test(values.name)) {
    throw new Error('--name is required.');
  }
  if (!['grammar', 'layout', 'quality', 'all'].includes(String(values.phase))) {
    throw new Error('Unknown phase.');
  }
  const manifest =
    options.manifest ?? `packages/mermaid/src/diagrams/${values.name}/validation/manifest.json`;
  const scripts = [
    'lint-diagram-ast.ts',
    'verify-grammar.ts',
    'fuzz-grammar.ts',
    'verify-db-isolation.ts',
  ];
  if (values.phase !== 'grammar') {
    scripts.push('verify-svg-geometry.ts');
  }
  if (values.phase === 'quality' || values.phase === 'all') {
    scripts.push('verify-quality-matrix.ts');
  }
  const reports = await runGateSequence(
    options,
    scripts.map((script) => ({
      gate: script.replace('.ts', ''),
      script,
      args:
        script === 'lint-diagram-ast.ts'
          ? ['--name', String(values.name)]
          : ['--manifest', manifest, '--seed', String(options.seed)],
    })),
    options.report ?? 'conductor/gate-report.json'
  );
  const summary = {
    schemaVersion: 1,
    status:
      reports.length === scripts.length && reports.every((report) => report.status === 'pass')
        ? 'pass'
        : 'fail',
    reports,
  };
  if (options.report) {
    await writeJson(withinRoot(options.root, options.report), summary);
  }
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
  process.exitCode = summary.status === 'pass' ? 0 : 1;
}
