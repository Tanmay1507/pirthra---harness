import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export type SandboxLanguage = 'javascript' | 'js' | 'typescript' | 'ts' | 'python' | 'py';

export interface SandboxFile {
  path: string;
  content: string;
}

export interface SandboxExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_TIMEOUT_MS = 15_000;
const MAX_OUTPUT_BYTES = 32_768;

/**
 * Builds a minimal, scrubbed environment so sandboxed code cannot read server secrets.
 */
function buildSanitizedEnv(): NodeJS.ProcessEnv {
  const safeKeys = [
    'PATH',
    'Path',
    'PATHEXT',
    'SYSTEMROOT',
    'SystemRoot',
    'COMSPEC',
    'ComSpec',
    'TEMP',
    'TMP',
    'HOME',
    'USERPROFILE',
    'NODE_ENV',
  ];

  const env: NodeJS.ProcessEnv = {};
  for (const key of safeKeys) {
    if (process.env[key]) {
      env[key] = process.env[key];
    }
  }
  env.PITHRA_SANDBOX = '1';
  return env;
}

/**
 * Safely resolves a relative file path inside the sandbox root, preventing path traversal.
 */
function resolveSandboxPath(sandboxDir: string, relPath: string): string {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const resolved = path.resolve(sandboxDir, normalized);
  if (!resolved.startsWith(sandboxDir + path.sep) && resolved !== sandboxDir) {
    throw new Error(`Unsafe sandbox file path: "${relPath}"`);
  }
  return resolved;
}

/**
 * Runs a command inside an isolated sandbox directory with timeout and output caps.
 */
export async function runInSandboxDir(
  sandboxDir: string,
  command: string,
  args: string[],
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<SandboxExecResult> {
  const clampedTimeout = Math.min(Math.max(timeoutMs, 500), MAX_TIMEOUT_MS);
  const start = Date.now();

  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: sandboxDir,
      env: buildSanitizedEnv(),
      shell: false,
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const appendBounded = (current: string, chunk: Buffer): string => {
      if (current.length >= MAX_OUTPUT_BYTES) return current;
      const remaining = MAX_OUTPUT_BYTES - current.length;
      const text = chunk.toString('utf8');
      return text.length > remaining
        ? `${current}${text.slice(0, remaining)}\n... [output truncated]`
        : current + text;
    };

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout = appendBounded(stdout, chunk);
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = appendBounded(stderr, chunk);
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, clampedTimeout);

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        exitCode: 1,
        stdout,
        stderr: stderr ? `${stderr}\n${err.message}` : err.message,
        timedOut,
        durationMs: Date.now() - start,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        exitCode: code ?? (timedOut ? 124 : 1),
        stdout: stdout.trim(),
        stderr: stderr.trim(),
        timedOut,
        durationMs: Date.now() - start,
      });
    });
  });
}

/**
 * Creates a temporary isolated sandbox directory, writes optional files, runs `fn`, and cleans up.
 */
export async function withSandbox<T>(
  files: SandboxFile[],
  fn: (sandboxDir: string) => Promise<T>
): Promise<T> {
  const sandboxDir = await fs.mkdtemp(path.join(os.tmpdir(), `pithra-sbx-${randomUUID().slice(0, 8)}-`));
  try {
    for (const file of files) {
      const target = resolveSandboxPath(sandboxDir, file.path);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.content, 'utf8');
    }
    return await fn(sandboxDir);
  } finally {
    await fs.rm(sandboxDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Executes a code snippet in an isolated temporary sandbox.
 */
export async function executeSandboxedCode(
  language: string,
  code: string,
  extraFiles: SandboxFile[] = []
): Promise<SandboxExecResult> {
  const lang = language.trim().toLowerCase() as SandboxLanguage;

  if (lang === 'javascript' || lang === 'js') {
    return withSandbox([{ path: 'main.mjs', content: code }, ...extraFiles], (dir) =>
      runInSandboxDir(dir, process.execPath, ['main.mjs'])
    );
  }

  if (lang === 'typescript' || lang === 'ts') {
    const tsxBin = path.resolve(
      process.cwd(),
      'node_modules',
      '.bin',
      process.platform === 'win32' ? 'tsx.cmd' : 'tsx'
    );
    return withSandbox([{ path: 'main.ts', content: code }, ...extraFiles], async (dir) => {
      try {
        await fs.access(tsxBin);
        return runInSandboxDir(dir, tsxBin, ['main.ts']);
      } catch {
        return runInSandboxDir(dir, process.execPath, ['--experimental-strip-types', 'main.ts']);
      }
    });
  }

  if (lang === 'python' || lang === 'py') {
    const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
    return withSandbox([{ path: 'main.py', content: code }, ...extraFiles], (dir) =>
      runInSandboxDir(dir, pythonCmd, ['main.py'])
    );
  }

  return {
    exitCode: 1,
    stdout: '',
    stderr: `Unsupported sandbox language "${language}". Supported: javascript, typescript, python.`,
    timedOut: false,
    durationMs: 0,
  };
}
