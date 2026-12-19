import { Types } from 'mongoose';
import { NormalizedUsage } from '../../shared/types';
import { Session } from '../DB/Session';
import { Artifact } from '../DB/Artifact';
import { calculateSavedUsd } from './tokenCounter';

export interface TelemetryInput {
  sessionId: Types.ObjectId | string;
  model: string;
  adapterUsage: NormalizedUsage;
  estimatedAssembledTokens: number;
  naiveHistoryTokens: number;
}

export interface TelemetryResult {
  usage: NormalizedUsage;
  usdSavedThisTurn: number;
  cumulativeSavedPct: number;
}

/**
 * Stage 3 Pipeline Middleware:
 * Records true token & cost savings in MongoDB and computes the live savings percentage
 * emitted to the React UI at the end of each turn.
 */
export async function recordTurnTelemetry(
  input: TelemetryInput
): Promise<TelemetryResult> {
  const {
    sessionId,
    model,
    adapterUsage,
    estimatedAssembledTokens,
    naiveHistoryTokens,
  } = input;

  const objectId = new Types.ObjectId(sessionId);

  // 1. Fallback to local estimate if a third-party OpenRouter model omits streaming usage
  const actualPromptTokens =
    adapterUsage.promptTokens > 0
      ? adapterUsage.promptTokens
      : estimatedAssembledTokens;

  // 2. Include raw tokens saved by Stage 1 Artifact Offloading in the naive baseline
  const [artifactAgg] = await Artifact.aggregate<{ offloadedDelta: number }>([
    { $match: { sessionId: objectId } },
    {
      $group: {
        _id: null,
        offloadedDelta: {
          $sum: { $subtract: ['$rawTokens', '$summaryTokens'] },
        },
      },
    },
  ]);

  const offloadedDelta = Math.max(0, artifactAgg?.offloadedDelta ?? 0);
  const trueNaivePromptTokens = Math.max(
    naiveHistoryTokens + offloadedDelta,
    actualPromptTokens
  );

  const savedTokens = Math.max(0, trueNaivePromptTokens - actualPromptTokens);

  const enrichedUsage: NormalizedUsage = {
    promptTokens: actualPromptTokens,
    cachedTokens: adapterUsage.cachedTokens,
    completionTokens: adapterUsage.completionTokens,
    naivePromptTokens: trueNaivePromptTokens,
    savedTokens,
  };

  // 3. Convert token reduction + prompt cache hits into USD saved
  const usdSavedThisTurn = calculateSavedUsd(model, enrichedUsage);

  // 4. Atomically increment cumulative session metrics in MongoDB
  const updatedSession = await Session.findByIdAndUpdate(
    objectId,
    {
      $inc: {
        'metrics.rawConversationTokens': trueNaivePromptTokens,
        'metrics.actualSentTokens': actualPromptTokens,
        'metrics.cachedInputTokens': adapterUsage.cachedTokens,
        'metrics.estimatedUsdSaved': usdSavedThisTurn,
      },
    },
   { returnDocument: 'after' }
  ).lean();

  // 5. Calculate cumulative savings percentage across the entire session
  const totalRaw = updatedSession?.metrics.rawConversationTokens ?? trueNaivePromptTokens;
  const totalActual = updatedSession?.metrics.actualSentTokens ?? actualPromptTokens;

  const cumulativeSavedPct =
    totalRaw > 0
      ? Number(Math.min(100, Math.max(0, ((totalRaw - totalActual) / totalRaw) * 100)).toFixed(1))
      : 0;

  return {
    usage: enrichedUsage,
    usdSavedThisTurn,
    cumulativeSavedPct,
  };
}