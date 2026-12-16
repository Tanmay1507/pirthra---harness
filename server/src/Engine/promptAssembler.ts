import { Types } from 'mongoose';
import {
  CanonicalPromptPayload,
  CanonicalTurn,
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
`.trim();

/**
 * Stage 2 Pipeline Middleware:
 * Builds a cache-safe CanonicalPromptPayload by loading ONLY uncompacted turns
 * after `latestCheckpoint.compactedUpToTurnIndex`.
 */
export async function assemblePrompt(
  session: ISession & { _id: Types.ObjectId },
  customSystemRules?: string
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
  const systemRules = (customSystemRules || DEFAULT_SYSTEM_RULES).trim();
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