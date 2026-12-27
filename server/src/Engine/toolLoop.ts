import { Types } from 'mongoose';
import { CheckKind, runAutomatedChecks } from './feedbackLoop';
import { callMcpTool } from './mcpClient';
import { adminTelemetry } from './adminTelemetry';
import { getRuntimeConfig } from './runtimeConfig';
import { executeSandboxedCode, SandboxFile } from './sandboxRunner';

export interface ToolDirectiveResult {
  hasDirectives: boolean;
  steps: string[];
  feedbackText: string;
}

const RUN_CODE_RE = /\[\[RUN_CODE:\s*([a-zA-Z0-9_-]+)\s*\]\]([\s\S]*?)\[\[\/RUN_CODE\]\]/g;
const RUN_CHECKS_RE = /\[\[RUN_CHECKS:\s*(syntax|typecheck|lint|test|all)\s*\]\]/i;
const FILE_BLOCK_RE = /\[\[FILE:\s*([^\]]+?)\s*\]\]([\s\S]*?)\[\[\/FILE\]\]/g;
const MCP_CALL_RE = /\[\[MCP_CALL:\s*([a-zA-Z0-9_-]+)\.([a-zA-Z0-9_.-]+)\s*(?:\|\s*([^\]]*))?\]\]/g;

function extractFileBlocks(text: string): SandboxFile[] {
  const files: SandboxFile[] = [];
  FILE_BLOCK_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FILE_BLOCK_RE.exec(text)) !== null) {
    const filePath = match[1]?.trim();
    const content = (match[2] ?? '').replace(/^\r?\n/, '');
    if (filePath) {
      files.push({ path: filePath, content });
    }
    if (files.length >= 10) break;
  }
  return files;
}

/**
 * Checks assistant output for sandbox, automated check, or MCP tool directives and executes them.
 */
export async function executeHarnessDirectives(
  assistantText: string,
  userId?: Types.ObjectId | string
): Promise<ToolDirectiveResult> {
  const outputs: string[] = [];
  const steps: string[] = [];

  const runtimeFeatures = getRuntimeConfig().features;

  // 1. [[RUN_CODE: lang]] ... [[/RUN_CODE]]
  RUN_CODE_RE.lastIndex = 0;
  let codeMatch: RegExpExecArray | null;
  let codeRuns = 0;
  while (runtimeFeatures.sandboxEnabled && (codeMatch = RUN_CODE_RE.exec(assistantText)) !== null && codeRuns < 2) {
    codeRuns++;
    const lang = codeMatch[1].trim();
    const code = codeMatch[2].trim();
    steps.push(`Running ${lang} in isolated sandbox`);
    const res = await executeSandboxedCode(lang, code);
    adminTelemetry.recordSandboxRun(res.exitCode === 0, res.exitCode !== 0 ? res.stderr || `Exit ${res.exitCode}` : undefined);
    outputs.push(
      [
        `[SANDBOX EXECUTION RESULT | Language: ${lang} | Exit Code: ${res.exitCode} | ${res.durationMs}ms]`,
        res.timedOut ? 'Status: Timed out' : '',
        res.stdout ? `STDOUT:\n${res.stdout}` : '',
        res.stderr ? `STDERR:\n${res.stderr}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
  }

  // 2. [[RUN_CHECKS: all|syntax|typecheck|lint|test]] with [[FILE: path]]...[[/FILE]]
  const checkMatch = assistantText.match(RUN_CHECKS_RE);
  if (checkMatch) {
    const kind = (checkMatch[1]?.toLowerCase() ?? 'all') as CheckKind;
    const files = extractFileBlocks(assistantText);
    steps.push(`Running automated ${kind} checks in sandbox`);
    const result = await runAutomatedChecks(files, kind);
    const checkLines = result.checks.map(
      (c) => `- ${c.name}: ${c.passed ? 'PASS' : `FAIL (exit ${c.exitCode})`}\n  ${c.output}`
    );
    outputs.push(
      [
        `[AUTOMATED CHECKS RESULT | Overall: ${result.passed ? 'PASSED' : 'FAILED'}]`,
        ...checkLines,
      ].join('\n')
    );
  }

  // 3. [[MCP_CALL: server.tool | {"arg": "value"}]]
  MCP_CALL_RE.lastIndex = 0;
  let mcpMatch: RegExpExecArray | null;
  let mcpCalls = 0;
  while (runtimeFeatures.mcpEnabled && (mcpMatch = MCP_CALL_RE.exec(assistantText)) !== null && mcpCalls < 3) {
    mcpCalls++;
    const serverName = mcpMatch[1].trim();
    const toolName = mcpMatch[2].trim();
    const rawArgs = mcpMatch[3]?.trim();
    let parsedArgs: Record<string, unknown> = {};
    if (rawArgs) {
      try {
        parsedArgs = JSON.parse(rawArgs) as Record<string, unknown>;
      } catch {
        outputs.push(`[MCP RESULT | ${serverName}.${toolName}]\nError: Invalid JSON arguments.`);
        continue;
      }
    }

    steps.push(`Calling MCP tool ${serverName}.${toolName}`);
    try {
      const mcpResult = await callMcpTool(serverName, toolName, parsedArgs, userId);
      outputs.push(`[MCP RESULT | ${serverName}.${toolName}]\n${mcpResult.slice(0, 12_000)}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'MCP call failed';
      adminTelemetry.recordMcpToolError(`${serverName}.${toolName}: ${msg}`);
      outputs.push(
        `[MCP RESULT | ${serverName}.${toolName}]\nError: ${msg}`
      );
    }
  }

  return {
    hasDirectives: outputs.length > 0,
    steps,
    feedbackText: outputs.join('\n\n'),
  };
}
