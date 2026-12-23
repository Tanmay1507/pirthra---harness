import fs from 'node:fs/promises';
import path from 'node:path';
import {
  runInSandboxDir,
  SandboxExecResult,
  SandboxFile,
  withSandbox,
} from './sandboxRunner';

export type CheckKind = 'syntax' | 'typecheck' | 'lint' | 'test' | 'all';

export interface SingleCheckResult {
  name: string;
  passed: boolean;
  exitCode: number;
  output: string;
  durationMs: number;
}

export interface FeedbackLoopResult {
  passed: boolean;
  checks: SingleCheckResult[];
}

function formatExecOutput(res: SandboxExecResult): string {
  const parts: string[] = [];
  if (res.timedOut) parts.push('[Timed out]');
  if (res.stdout) parts.push(res.stdout);
  if (res.stderr) parts.push(res.stderr);
  return parts.join('\n').trim() || (res.exitCode === 0 ? 'OK' : `Exited with code ${res.exitCode}`);
}

function localBin(name: string): string {
  return path.resolve(
    process.cwd(),
    'node_modules',
    '.bin',
    process.platform === 'win32' ? `${name}.cmd` : name
  );
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * Runs automated syntax, typecheck, lint, and test checks on files inside an isolated sandbox.
 */
export async function runAutomatedChecks(
  files: SandboxFile[],
  kind: CheckKind = 'all'
): Promise<FeedbackLoopResult> {
  if (!files.length) {
    return {
      passed: false,
      checks: [
        {
          name: 'input',
          passed: false,
          exitCode: 1,
          output: 'No files provided to check.',
          durationMs: 0,
        },
      ],
    };
  }

  return withSandbox(files, async (dir) => {
    const checks: SingleCheckResult[] = [];
    const jsFiles = files.filter((f) => /\.(m|c)?js$/i.test(f.path));
    const tsFiles = files.filter((f) => /\.(ts|tsx)$/i.test(f.path));
    const pyFiles = files.filter((f) => /\.py$/i.test(f.path));
    const testFiles = files.filter((f) => /\.(test|spec)\.(m|c)?(js|ts)$/i.test(f.path));

    // 1. JS syntax check (`node --check`)
    if ((kind === 'syntax' || kind === 'lint' || kind === 'all') && jsFiles.length > 0) {
      for (const f of jsFiles.slice(0, 5)) {
        const res = await runInSandboxDir(dir, process.execPath, ['--check', f.path]);
        checks.push({
          name: `syntax:${f.path}`,
          passed: res.exitCode === 0,
          exitCode: res.exitCode,
          output: formatExecOutput(res),
          durationMs: res.durationMs,
        });
      }
    }

    // 2. Python syntax check (`python -m py_compile`)
    if ((kind === 'syntax' || kind === 'lint' || kind === 'all') && pyFiles.length > 0) {
      const pyCmd = process.platform === 'win32' ? 'python' : 'python3';
      for (const f of pyFiles.slice(0, 5)) {
        const res = await runInSandboxDir(dir, pyCmd, ['-m', 'py_compile', f.path]);
        checks.push({
          name: `syntax:${f.path}`,
          passed: res.exitCode === 0,
          exitCode: res.exitCode,
          output: formatExecOutput(res),
          durationMs: res.durationMs,
        });
      }
    }

    // 3. TypeScript typecheck (`tsc --noEmit`)
    if ((kind === 'typecheck' || kind === 'lint' || kind === 'all') && tsFiles.length > 0) {
      const tscBin = localBin('tsc');
      if (await fileExists(tscBin)) {
        const res = await runInSandboxDir(dir, tscBin, [
          '--noEmit',
          '--target',
          'ES2022',
          '--module',
          'ESNext',
          '--moduleResolution',
          'Bundler',
          '--strict',
          ...tsFiles.map((f) => f.path),
        ]);
        checks.push({
          name: 'typecheck:tsc',
          passed: res.exitCode === 0,
          exitCode: res.exitCode,
          output: formatExecOutput(res),
          durationMs: res.durationMs,
        });
      }
    }

    // 4. Node built-in test runner (`node --test`) for test files
    if ((kind === 'test' || kind === 'all') && testFiles.length > 0) {
      const jsTests = testFiles.filter((f) => /\.(m|c)?js$/i.test(f.path));
      if (jsTests.length > 0) {
        const res = await runInSandboxDir(dir, process.execPath, [
          '--test',
          ...jsTests.map((f) => f.path),
        ]);
        checks.push({
          name: 'test:node',
          passed: res.exitCode === 0,
          exitCode: res.exitCode,
          output: formatExecOutput(res),
          durationMs: res.durationMs,
        });
      }
    }

    // 5. Python unittest if test_*.py files exist
    if ((kind === 'test' || kind === 'all') && pyFiles.some((f) => /test_.*\.py$/i.test(f.path))) {
      const pyCmd = process.platform === 'win32' ? 'python' : 'python3';
      const res = await runInSandboxDir(dir, pyCmd, ['-m', 'unittest', 'discover', '-s', '.']);
      checks.push({
        name: 'test:unittest',
        passed: res.exitCode === 0,
        exitCode: res.exitCode,
        output: formatExecOutput(res),
        durationMs: res.durationMs,
      });
    }

    if (checks.length === 0) {
      checks.push({
        name: 'checks',
        passed: true,
        exitCode: 0,
        output: 'No applicable automated checks for the provided file types.',
        durationMs: 0,
      });
    }

    return {
      passed: checks.every((c) => c.passed),
      checks,
    };
  });
}
