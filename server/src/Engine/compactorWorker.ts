import { Types } from 'mongoose';
import { CanonicalTurn, ProviderId, WorkingMemory } from '../../shared/types';
import { Session } from '../DB/Session';
import { Turn } from '../DB/turn';
import { getAdapter } from '../domain/llmPort';
import { cacheDel } from '../../util/redis';
import { countTurnsTokens } from './tokenCounter';
import { requireEnv, requireNumberEnv } from '../../util/env';
import { adminTelemetry } from './adminTelemetry';
import { getRuntimeConfig } from './runtimeConfig';

export interface CompactionOptions {
  force?: boolean; // Set true when the user clicks "Compact Now" manually
  apiKey?: string;
  provider?: ProviderId;
}

export interface CompactionResult {
  compacted: boolean;
  reason?: string;
  workingMemory?: WorkingMemory;
  checkpointIndex?: number;
}

const TOKEN_THRESHOLD = requireNumberEnv('COMPACTION_TOKEN_THRESHOLD');
const KEEP_RECENT_TURNS = 2; // Keep the latest user/assistant exchange verbatim
const COMPACTOR_PROVIDER = requireEnv('COMPACTOR_PROVIDER') as ProviderId;

// In-memory lock to prevent concurrent compaction runs on the same session
const activeCompactions = new Set<string>();

/**
 * Lane 2 Background Worker:
 * Evaluates uncompacted tail tokens and, when above threshold (or forced),
 * rolls older turns into a frozen Checkpoint and refreshes WorkingMemory.
 */
export async function maybeRunCompaction(
  sessionId: Types.ObjectId | string,
  options: CompactionOptions = {}
): Promise<CompactionResult> {
  const idStr = sessionId.toString();

  if (!options.force && !getRuntimeConfig().features.autoCompactionEnabled) {
    return { compacted: false, reason: 'Auto-compaction is disabled by runtime config.' };
  }

  if (activeCompactions.has(idStr)) {
    return { compacted: false, reason: 'Compaction already in progress for this session.' };
  }

  activeCompactions.add(idStr);
  adminTelemetry.recordCompactorStart();
  let compactionSucceeded = false;
  let compactionErrMsg: string | undefined;

  try {
    const session = await Session.findById(idStr);
    if (!session) {
      return { compacted: false, reason: 'Session not found.' };
    }

    const currentCheckpointIndex = session.latestCheckpoint?.compactedUpToTurnIndex ?? 0;

    // 1. Load all currently uncompacted turns
    const uncompactedDocs = await Turn.find({
      sessionId: session._id,
      turnIndex: { $gt: currentCheckpointIndex },
    })
      .sort({ turnIndex: 1 })
      .lean();

    const canonicalTail: CanonicalTurn[] = uncompactedDocs.map((doc) => ({
      turnIndex: doc.turnIndex,
      role: doc.role,
      content: doc.content,
      provider: doc.provider,
      model: doc.model,
      tokenCount: doc.tokenCount,
      artifactRefs: doc.artifactIds?.map((id) => id.toString()) ?? [],
      isCompacted: doc.isCompacted,
    }));

    const tailTokens = countTurnsTokens(canonicalTail);

    // 2. Check if threshold is crossed (unless manually forced)
    if (!options.force && tailTokens < TOKEN_THRESHOLD) {
      return {
        compacted: false,
        reason: `Tail tokens (${tailTokens}) below threshold (${TOKEN_THRESHOLD}).`,
      };
    }

    // Ensure we have enough turns to freeze while keeping recent context intact
    const keepCount = options.force ? 1 : KEEP_RECENT_TURNS;
    if (canonicalTail.length <= keepCount) {
      return {
        compacted: false,
        reason: 'Not enough turns in tail to compact safely.',
      };
    }

    // 3. Slice older turns to compact; leave the newest turns verbatim
    const turnsToCompact = canonicalTail.slice(0, canonicalTail.length - keepCount);
    const newCheckpointIndex = turnsToCompact[turnsToCompact.length - 1].turnIndex;

    // 4. Call fast compactor LLM via Hexagonal LLMPort.
    // Prefer the user's active provider/key when provided so BYOK/OAuth users can compact without server env keys.
    const compactorProvider: ProviderId =
      options.apiKey && options.provider ? options.provider : COMPACTOR_PROVIDER;
    const compactorAdapter = getAdapter(compactorProvider, options.apiKey);
    const { updatedMemory, newCheckpointSummary } = await compactorAdapter.compactHistory(
      session.workingMemory,
      session.latestCheckpoint?.summary ?? '',
      turnsToCompact
    );

    // 5. Commit updated WorkingMemory & Checkpoint to Session
    session.workingMemory = updatedMemory;
    session.latestCheckpoint = {
      summary: newCheckpointSummary,
      compactedUpToTurnIndex: newCheckpointIndex,
      updatedAt: new Date(),
    };
    await session.save();

    // 6. Mark compacted turns in MongoDB so Stage 2 skips them on future requests
    await Turn.updateMany(
      {
        sessionId: session._id,
        turnIndex: { $gt: currentCheckpointIndex, $lte: newCheckpointIndex },
      },
      { $set: { isCompacted: true } }
    );

    await cacheDel(
      `sessions:user:${session.userId.toString()}`,
      `session:${session.userId.toString()}:${idStr}`
    );

    console.log(
      `[Pithra Lane 2] Compacted session ${idStr} up to turn #${newCheckpointIndex} (freed ${tailTokens} tail tokens)`
    );

    compactionSucceeded = true;
    return {
      compacted: true,
      workingMemory: updatedMemory,
      checkpointIndex: newCheckpointIndex,
    };
  } catch (err) {
    compactionErrMsg = err instanceof Error ? err.message : 'Unknown compaction error';
    console.error(`[Pithra Lane 2] Compaction failed for session ${idStr}:`, err);
    return {
      compacted: false,
      reason: compactionErrMsg,
    };
  } finally {
    // Always release the session lock
    activeCompactions.delete(idStr);
    adminTelemetry.recordCompactorFinish(compactionSucceeded || !compactionErrMsg, compactionErrMsg);
  }
}