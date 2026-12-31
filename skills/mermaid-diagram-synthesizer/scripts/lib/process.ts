import { spawn } from 'node:child_process';

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export async function command(
  executable: string,
  args: string[],
  cwd: string,
  timeoutMs = 300000,
  input?: string
): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
      env: { ...process.env, CI: 'true', GIT_TERMINAL_PROMPT: '0' },
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let exceeded = false;
    const limit = 8 * 1024 * 1024;
    const terminate = () => {
      try {
        if (process.platform !== 'win32' && child.pid) {
          process.kill(-child.pid, 'SIGKILL');
        } else {
          child.kill('SIGKILL');
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ESRCH') {
          child.kill('SIGKILL');
        }
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      terminate();
    }, timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      if (stdout.length + stderr.length > limit) {
        exceeded = true;
        stdout = stdout.slice(-limit);
        terminate();
      }
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
      if (stdout.length + stderr.length > limit) {
        exceeded = true;
        stderr = stderr.slice(-limit);
        terminate();
      }
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (exceeded) {
        stderr = `${stderr.slice(-limit)}\nCommand output exceeded the 8 MiB limit.`;
      }
      resolve({
        exitCode: exceeded ? 1 : (code ?? 1),
        stdout,
        stderr,
        timedOut,
      });
    });
    child.stdin.on('error', () => {
      /* Early child exit is reported by close. */
    });
    child.stdin.end(input);
  });
}

export async function mustRun(
  executable: string,
  args: string[],
  cwd: string,
  timeoutMs = 300000
): Promise<string> {
  const result = await command(executable, args, cwd, timeoutMs);
  if (result.exitCode !== 0 || result.timedOut) {
    throw new Error(
      `${executable} ${args.join(' ')} failed${result.timedOut ? ' (timeout)' : ''}: ${result.stderr.slice(-6000) || result.stdout.slice(-6000)}`
    );
  }
  return result.stdout.trim();
}
