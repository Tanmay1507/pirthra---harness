import { Types } from 'mongoose';
import { Artifact } from '../DB/Artifact';
import { countTokens } from './tokenCounter';
import { requireNumberEnv } from '../../util/env';

export interface OffloadResult {
  processedContent: string;     // Cleaned prompt text (with pointer replacing huge blocks)
  artifactIds: Types.ObjectId[]; // MongoDB IDs of any offloaded artifacts
  rawTokens: number;             // Original token count before offloading
  finalTokens: number;           // Token count after replacing with pointer
  wasOffloaded: boolean;
}

const DEFAULT_THRESHOLD = requireNumberEnv('ARTIFACT_OFFLOAD_THRESHOLD');

/**
 * Stage 1 Pipeline Middleware:
 * Checks if a user message contains oversized logs/code (> threshold).
 * If so, saves the raw payload to MongoDB and replaces it with a compact pointer.
 */
export async function offloadArtifacts(
  sessionId: Types.ObjectId | string,
  rawMessage: string,
  threshold: number = DEFAULT_THRESHOLD
): Promise<OffloadResult> {
  const rawTokens = countTokens(rawMessage);

  // Fast path: normal conversational prompts pass straight through
  if (rawTokens <= threshold) {
    return {
      processedContent: rawMessage,
      artifactIds: [],
      rawTokens,
      finalTokens: rawTokens,
      wasOffloaded: false,
    };
  }

  // Try to isolate an oversized fenced code block (```...```) so we keep the user's question intact
  const codeBlockMatch = rawMessage.match(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/);

  let label = 'pasted_context.txt';
  let mimeType = 'text/plain';
  let payloadToOffload = rawMessage;
  let surroundingQuestion = '';

  if (codeBlockMatch && countTokens(codeBlockMatch[2]) > threshold * 0.6) {
    const lang = codeBlockMatch[1] || 'txt';
    payloadToOffload = codeBlockMatch[2].trim();
    label = `snippet.${lang}`;
    mimeType = lang === 'json' ? 'application/json' : `text/x-${lang}`;
    surroundingQuestion = rawMessage.replace(codeBlockMatch[0], '{{ARTIFACT_POINTER}}').trim();
  } else {
    // Entire message is a massive raw paste (e.g., raw terminal log or document)
    label = detectLabelFromContent(rawMessage);
    surroundingQuestion = '{{ARTIFACT_POINTER}}';
  }

  const payloadRawTokens = countTokens(payloadToOffload);
  const compactSummary = buildStructuralDigest(payloadToOffload);

  // Persist raw content to MongoDB
  const artifact = await Artifact.create({
    sessionId,
    label,
    mimeType,
    rawContent: payloadToOffload,
    compactSummary,
    rawTokens: payloadRawTokens,
    summaryTokens: countTokens(compactSummary),
  });

  // Format the compact pointer injected into the LLM prompt
  const pointerBlock = [
    `[Artifact #${artifact._id.toString()} | File: "${label}" | ${payloadRawTokens} tokens offloaded to DB]`,
    `Summary: ${compactSummary}`,
  ].join('\n');

  const processedContent = surroundingQuestion.replace('{{ARTIFACT_POINTER}}', pointerBlock);
  const finalTokens = countTokens(processedContent);

  return {
    processedContent,
    artifactIds: [artifact._id],
    rawTokens,
    finalTokens,
    wasOffloaded: true,
  };
}

/**
 * Fetches the full raw content of an offloaded artifact from MongoDB when needed.
 */
export async function getArtifactRawContent(artifactId: string): Promise<string | null> {
  const artifact = await Artifact.findById(artifactId).lean();
  return artifact ? artifact.rawContent : null;
}

/**
 * Builds a fast, zero-latency summary of logs, JSON, or code without making an extra LLM call.
 */
function buildStructuralDigest(text: string): string {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const totalLines = lines.length;

  // 1. Capture high-signal error/exception lines (crucial for debugging logs)
  const errorLines = lines
    .filter((line) => /(error|exception|failed|fatal|traceback|enoent|econnrefused|typeerror|syntaxerror)/i.test(line))
    .slice(0, 4);

  // 2. Capture code structure declarations (functions, classes, routes, exports)
  const symbolLines = lines
    .filter((line) => /^(export\s+)?(async\s+)?(function|class|interface|const|def|router\.|app\.)\s+/i.test(line))
    .slice(0, 5);

  // 3. Always include first 2 and last 2 lines for immediate context boundaries
  const head = lines.slice(0, 2).join(' | ');
  const tail = totalLines > 4 ? lines.slice(-2).join(' | ') : '';

  const parts: string[] = [`${totalLines} lines total.`];

  if (errorLines.length > 0) {
    parts.push(`Key errors: ${errorLines.join(' ; ')}`);
  }
  if (symbolLines.length > 0) {
    parts.push(`Key symbols: ${symbolLines.join(' ; ')}`);
  }
  parts.push(`Start: "${head.slice(0, 160)}"`);
  if (tail) {
    parts.push(`End: "${tail.slice(0, 160)}"`);
  }

  return parts.join(' ');
}

/**
 * Infers a clean label for raw un-fenced pastes.
 */
function detectLabelFromContent(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'payload.json';
  if (/(traceback|at\s+\w+\s+\(|error:|exception)/i.test(trimmed)) return 'error_trace.log';
  return 'pasted_document.txt';
}