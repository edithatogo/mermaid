import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { executeGate, existingWithinRoot } from './gate.js';
import type { GateOptions, GateReport } from './gate.js';
import { loadGrammarManifest } from './grammar-loader.js';
import type { GrammarOperation } from './grammar-contracts.js';

export async function superviseGrammar(
  operation: GrammarOperation,
  options: GateOptions
): Promise<GateReport> {
  return executeGate(operation, options, async (report) => {
    const manifest = await loadGrammarManifest(options);
    const timeoutMs = manifest.grammar.timeoutMs ?? 60000;
    const adapterFilename = await existingWithinRoot(options.root, manifest.grammar.adapter);
    const adapterSha256 = createHash('sha256')
      .update(await readFile(adapterFilename))
      .digest('hex');
    const result = await new Promise<{
      code: number | null;
      stdout: string;
      stderr: string;
      timedOut: boolean;
      oversized: boolean;
    }>((resolve, reject) => {
      const child = spawn(
        process.execPath,
        [
          '--import',
          import.meta.resolve('tsx'),
          fileURLToPath(new URL('./grammar-worker.ts', import.meta.url)),
        ],
        {
          cwd: options.root,
          stdio: ['pipe', 'pipe', 'pipe'],
          shell: false,
          env: { ...process.env, FORCE_COLOR: '0' },
        }
      );
      let stdout = '';
      let stderr = '';
      let timedOut = false;
      let oversized = false;
      const timeout = setTimeout(() => {
        timedOut = true;
        child.kill('SIGKILL');
      }, timeoutMs);
      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        stdout += chunk;
        if (stdout.length > 2_000_000) {
          oversized = true;
          child.kill('SIGKILL');
        }
      });
      child.stderr.on('data', (chunk: string) => {
        stderr += chunk;
        if (stderr.length > 2_000_000) {
          oversized = true;
          child.kill('SIGKILL');
        }
      });
      child.on('error', (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      child.on('close', (code) => {
        clearTimeout(timeout);
        resolve({ code, stdout, stderr, timedOut, oversized });
      });
      child.stdin.on('error', () => {
        /* Child exit is handled by close and its diagnostic output. */
      });
      child.stdin.end(
        JSON.stringify({
          operation,
          options: { ...options, report: undefined },
        })
      );
    });
    if (result.timedOut || result.oversized) {
      report.diagnostics.push({
        code: result.timedOut ? 'HARNESS_TIMEOUT' : 'HARNESS_OUTPUT_LIMIT',
        message: result.timedOut
          ? `The isolated grammar process exceeded ${timeoutMs} ms and was terminated.`
          : 'The isolated grammar process exceeded its 2 MB output limit and was terminated.',
      });
      return;
    }
    let childReport: GateReport;
    try {
      childReport = JSON.parse(result.stdout) as GateReport;
    } catch {
      report.diagnostics.push({
        code: 'INVALID_WORKER_REPORT',
        message: 'The grammar process did not return a valid JSON report.',
        details: {
          exitCode: result.code,
          stderr: result.stderr.slice(-8000),
          stdout: result.stdout.slice(-8000),
        },
      });
      return;
    }
    if (
      childReport.schemaVersion !== 1 ||
      childReport.gate !== operation ||
      !['pass', 'fail', 'blocked'].includes(childReport.status) ||
      !Array.isArray(childReport.diagnostics) ||
      typeof childReport.measurements !== 'object' ||
      result.code !== (childReport.status === 'pass' ? 0 : childReport.status === 'fail' ? 1 : 2)
    ) {
      report.diagnostics.push({
        code: 'INCONSISTENT_WORKER_REPORT',
        message: 'The grammar process report and exit code disagree.',
      });
      return;
    }
    report.status = childReport.status;
    report.diagnostics = childReport.diagnostics;
    report.measurements = {
      ...childReport.measurements,
      processTimeoutMs: timeoutMs,
      adapterPath: manifest.grammar.adapter,
      adapterSha256,
    };
    if (result.stderr.trim()) {
      report.measurements.workerStderr = result.stderr.slice(-8000);
    }
  });
}
