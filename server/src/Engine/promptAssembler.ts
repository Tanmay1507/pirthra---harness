import { Types } from 'mongoose';
import {
  CanonicalPromptPayload,
  CanonicalTurn,
  WorkspaceContext,
} from '../../shared/types';
import { ISession } from '../DB/Session';
import { Turn } from '../DB/turn';
import { countTokens, countTurnsTokens } from './tokenCounter';

export interface AssembleResult {
  payload: CanonicalPromptPayload;
  estimatedAssembledTokens: number; // Tokens Pithra is actually sending
  naiveHistoryTokens: number;       // What sending the full raw history would cost
  uncompactedTailTokens: number;    // Used by Lane 2 to decide if compaction is needed
}

const DEFAULT_SYSTEM_RULES = `
You are an AI assistant running inside Pithra, a context-preserving multi-model harness.
- Follow the FROZEN CONVERSATION CHECKPOINT and ACTIVE WORKING MEMORY seamlessly—even if an earlier turn was answered by a different AI model.
- Treat locked decisions and constraints in Working Memory as active requirements unless the user explicitly changes them.
- When you see a pointer like [Artifact #<id> | File: "..." | ...], rely on its summary and surrounding context; do not ask the user to re-paste the full file unless deeper line-by-line inspection is strictly required.
- When you see a [YOUTUBE VIDEO CONTEXT | ...] block in a user message, Pithra has already fetched that video's metadata and transcript for you—use it directly to answer the user's question.
- When you see a [WEB PAGE CONTEXT | ...] or [WEB SEARCH RESULTS | ...] block in a user message, Pithra has already fetched that live internet content for you—use it directly to answer accurately and cite source URLs where helpful.
`.trim();

const MAX_WORKSPACE_TREE_PATHS = 400;

function formatWorkspaceRules(workspace?: WorkspaceContext): string {
  if (!workspace || !workspace.fileTree?.length) return '';

  const paths = workspace.fileTree.slice(0, MAX_WORKSPACE_TREE_PATHS);
  const truncatedNote =
    workspace.fileTree.length > MAX_WORKSPACE_TREE_PATHS
      ? `\n... (${workspace.fileTree.length - MAX_WORKSPACE_TREE_PATHS} more files omitted)`
      : '';

  return [
    '',
    `LOCAL WORKSPACE CONNECTED: "${workspace.folderName}" (${workspace.fileTree.length} files)`,
    'The user opened this folder locally in their browser. File contents stay on their machine unless you specifically request them.',
    'If you need to inspect one or more files from the list below to answer accurately, output ONLY lines in this exact format and stop:',
    '[[READ_FILE: relative/path/to/file]]',
    'Once the user message provides the requested file contents, answer their question directly.',
    'Workspace files:',
    ...paths.map((p) => `- ${p}`),
  ]
    .join('\n')
    .concat(truncatedNote);
}

/**
 * Stage 2 Pipeline Middleware:
 * Builds a cache-safe CanonicalPromptPayload by loading ONLY uncompacted turns
 * after `latestCheckpoint.compactedUpToTurnIndex`.
 */
export async function assemblePrompt(
  session: ISession & { _id: Types.ObjectId },
  customSystemRules?: string,
  workspace?: WorkspaceContext
): Promise<AssembleResult> {
  const checkpointIndex = session.latestCheckpoint?.compactedUpToTurnIndex ?? 0;

  // 1. Query ONLY uncompacted tail turns using the { sessionId: 1, turnIndex: 1 } compound index
  const rawTailDocs = await Turn.find({
    sessionId: session._id,
    turnIndex: { $gt: checkpointIndex },
  })
    .sort({ turnIndex: 1 })
    .lean();

  const tailTurns: CanonicalTurn[] = rawTailDocs.map((doc) => ({
    turnIndex: doc.turnIndex,
    role: doc.role,
    content: doc.content,
    provider: doc.provider,
    model: doc.model,
    tokenCount: doc.tokenCount,
    artifactRefs: doc.artifactIds?.map((id) => id.toString()) ?? [],
    isCompacted: doc.isCompacted,
  }));

  // 2. Assemble the CanonicalPromptPayload in strict Static -> Dynamic order
  const baseRules = (customSystemRules || DEFAULT_SYSTEM_RULES).trim();
  const systemRules = `${baseRules}${formatWorkspaceRules(workspace)}`.trim();
  const checkpointSummary = (session.latestCheckpoint?.summary || '').trim();

  const payload: CanonicalPromptPayload = {
    model: session.activeModel,
    systemRules,
    checkpointSummary,
    workingMemory: {
      goal: session.workingMemory?.goal ?? '',
      decisions: session.workingMemory?.decisions ?? [],
      constraints: session.workingMemory?.constraints ?? [],
      activeEntities: session.workingMemory?.activeEntities ?? [],
    },
    tailTurns,
  };

  // 3. Calculate exact token counts for telemetry & Lane 2 compaction triggers
  const staticPrefixTokens =
    countTokens(payload.systemRules) + countTokens(payload.checkpointSummary);
  const workingMemoryTokens = countTokens(JSON.stringify(payload.workingMemory));
  const uncompactedTailTokens = countTurnsTokens(tailTurns);

  const estimatedAssembledTokens =
    staticPrefixTokens + workingMemoryTokens + uncompactedTailTokens;

  // 4. Sum total raw tokens across ALL turns in this session (including compacted ones)
  // Uses MongoDB aggregation so old compacted message text never needs to be loaded into RAM
  const [aggResult] = await Turn.aggregate<{ totalNaiveTokens: number }>([
    { $match: { sessionId: session._id } },
    {
      $group: {
        _id: null,
        totalNaiveTokens: { $sum: '$tokenCount' },
      },
    },
  ]);

  const rawAllTurnsTokens = aggResult?.totalNaiveTokens ?? uncompactedTailTokens;
  const naiveHistoryTokens = countTokens(payload.systemRules) + rawAllTurnsTokens;

  return {
    payload,
    estimatedAssembledTokens,
    naiveHistoryTokens: Math.max(naiveHistoryTokens, estimatedAssembledTokens),
    uncompactedTailTokens,
  };
}