import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

const execute = promisify(execFile);
const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const parser = join(root, 'packages/parser');
const compiler = require.resolve('typescript/bin/tsc');

it('packs twice without corrupting the published parser declarations', async () => {
  const temporary = await mkdtemp(join(tmpdir(), 'mermaid-parser-prepack-'));
  const project = join(temporary, 'project');
  const packageRoot = join(project, 'packages/parser');
  const artifacts = join(temporary, 'artifacts');
  const commands: { argv: string[]; stdout: string; stderr: string; exitCode: number | null }[] =
    [];
  const run = async (argv: string[], cwd: string) => {
    try {
      const result = await execute(argv[0], argv.slice(1), {
        cwd,
        maxBuffer: 10 * 1024 * 1024,
      });
      commands.push({ argv, ...result, exitCode: 0 });
      return result.stdout;
    } catch (error) {
      const result = error as Error & { code?: number; stdout?: string; stderr?: string };
      commands.push({
        argv,
        stdout: result.stdout ?? '',
        stderr: result.stderr ?? '',
        exitCode: typeof result.code === 'number' ? result.code : null,
      });
      throw error;
    } finally {
      await writeFile(join(artifacts, 'commands.json'), JSON.stringify(commands, null, 2));
    }
  };
  try {
    await mkdir(artifacts, { recursive: true });
    await cp(parser, packageRoot, {
      recursive: true,
      filter: (source) =>
        !['node_modules', 'dist'].includes(relative(parser, source).split(sep)[0]),
    });
    await cp(join(root, 'tsconfig.json'), join(project, 'tsconfig.json'));
    await cp(join(root, 'package.json'), join(project, 'package.json'));
    await symlink(join(root, 'node_modules'), join(project, 'node_modules'), 'junction');
    await symlink(join(parser, 'node_modules'), join(packageRoot, 'node_modules'), 'junction');
    await run(
      [process.execPath, compiler, '-p', 'tsconfig.json', '--emitDeclarationOnly'],
      packageRoot
    );
    await cp(join(packageRoot, 'dist/src/index.d.ts'), join(artifacts, 'unbundled-index.d.ts'));

    const hashes: string[] = [];
    for (const attempt of ['first', 'second']) {
      const destination = join(artifacts, attempt);
      await mkdir(destination);
      await run(['pnpm', 'pack', '--pack-destination', destination], packageRoot);
      const tarballs = (await readdir(destination)).filter((name) => name.endsWith('.tgz'));
      expect(tarballs).toHaveLength(1);
      const declaration = await run(
        ['tar', '-xOf', join(destination, tarballs[0]), 'package/dist/src/index.d.ts'],
        packageRoot
      );
      await writeFile(join(artifacts, `${attempt}-index.d.ts`), declaration);
      const consumer = join(packageRoot, `${attempt}-consumer`);
      await mkdir(consumer);
      await writeFile(join(consumer, 'index.d.ts'), declaration);
      await writeFile(
        join(consumer, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: {
            strict: true,
            noEmit: true,
            skipLibCheck: false,
            types: [],
            target: 'ES2024',
            lib: ['DOM', 'ES2024'],
            module: 'nodenext',
            moduleResolution: 'nodenext',
          },
          files: ['index.d.ts'],
        })
      );
      await run([process.execPath, compiler, '-p', join(consumer, 'tsconfig.json')], packageRoot);
      hashes.push(createHash('sha256').update(declaration).digest('hex'));
    }
    expect(hashes[1]).toBe(hashes[0]);
  } finally {
    // Optional test artifacts retain the actual tarballs, declaration bytes and command results.
    const evidence = process.env.PARSER_PACK_EVIDENCE_DIR;
    if (evidence) {
      await cp(artifacts, join(evidence, basename(temporary)), { recursive: true });
    }
    await rm(temporary, { recursive: true, force: true });
  }
}, 120000);
