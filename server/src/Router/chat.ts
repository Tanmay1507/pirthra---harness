import { randomUUID } from 'node:crypto';
import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import {
  FileEditProposal,
  HarnessSSEEvent,
  ProviderId,
  WorkspaceContext,
} from '../../shared/types';
import { Session } from '../DB/Session';
import { Turn } from '../DB/turn';
import { User } from '../DB/User';
import { decryptSecret } from '../../util/crypto';
import { cacheDel } from '../../util/redis';
import { getAdapter } from '../domain/llmPort';
import { offloadArtifacts } from '../Engine/artifactOffloader';
import { assemblePrompt } from '../Engine/promptAssembler';
import { recordTurnTelemetry } from '../Engine/telemetryMeter';
import { maybeRunCompaction } from '../Engine/compactorWorker';
import { countTokens } from '../Engine/tokenCounter';
import {
  extractYouTubeVideoIds,
  fetchYouTubeVideoContext,
  formatYouTubeContextBlock,
} from '../Engine/youtubeFetcher';
import {
  extractWebUrls,
  fetchWebPageContext,
  formatWebPageContextBlock,
  formatWebSearchBlock,
  searchWeb,
  shouldAutoSearchWeb,
} from '../Engine/webFetcher';
import { executeHarnessDirectives } from '../Engine/toolLoop';
import { getRuntimeConfig } from '../Engine/runtimeConfig';
import { adminTelemetry } from '../Engine/adminTelemetry';

const router = Router();

interface ChatRequestBody {
  sessionId: string;
  message: string;
  provider?: ProviderId;
  model?: string;
  workspace?: WorkspaceContext;
}

function extractRequestedFilePaths(text: string): string[] {
  const matches = text.matchAll(/\[\[READ_FILE:\s*([^\]]+?)\s*\]\]/g);
  const unique = new Set<string>();
  for (const match of matches) {
    const filePath = match[1]?.trim();
    if (filePath) {
      unique.add(filePath);
    }
    if (unique.size >= 5) break;
  }
  return Array.from(unique);
}

function stripSingleEdgeNewline(value: string): string {
  return value.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
}

function extractFileEditProposals(text: string): FileEditProposal[] {
  const proposals: FileEditProposal[] = [];

  const editRegex = /\[\[EDIT_FILE:\s*([^\]]+?)\s*\]\]\r?\n([\s\S]*?)\[\[\/EDIT_FILE\]\]/g;
  for (const match of text.matchAll(editRegex)) {
    const filePath = match[1]?.trim();
    const body = match[2] ?? '';
    const blockMatch = body.match(
      /<<<<<<< SEARCH\r?\n([\s\S]*?)\r?\n=======\r?\n([\s\S]*?)\r?\n>>>>>>> REPLACE/
    );
    if (filePath && blockMatch) {
      proposals.push({
        id: randomUUID(),
        path: filePath,
        action: 'patch',
        target: blockMatch[1],
        content: blockMatch[2],
      });
    }
    if (proposals.length >= 10) return proposals;
  }

  const writeRegex = /\[\[WRITE_FILE:\s*([^\]]+?)\s*\]\]\r?\n([\s\S]*?)\[\[\/WRITE_FILE\]\]/g;
  for (const match of text.matchAll(writeRegex)) {
    const filePath = match[1]?.trim();
    const body = stripSingleEdgeNewline(match[2] ?? '');
    if (filePath) {
      proposals.push({
        id: randomUUID(),
        path: filePath,
        action: 'write',
        content: body,
      });
    }
    if (proposals.length >= 10) return proposals;
  }

  return proposals;
}

/**
 * Helper to emit typed Server-Sent Events (SSE) matching shared/types.ts
 */
function sendSSE(res: Response, event: HarnessSSEEvent): void {
  if (!res.writableEnded) {
    res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  }
}

/**
 * POST /api/chat
 * Lane 1 Foreground Pipeline:
 * Handles mid-thread model switches, artifact offloading, cache-safe assembly,
 * real-time SSE token streaming, telemetry metering, and triggers Lane 2 compaction.
 */
router.post('/', async (req: Request, res: Response): Promise<void> => {
  const runtimeCfg = getRuntimeConfig();
  if (runtimeCfg.maintenanceMode && req.userRecord?.role !== 'admin') {
    res.status(503).json({
      error: runtimeCfg.maintenanceBanner || 'Pithra is undergoing maintenance. Please try again shortly.',
    });
    return;
  }

  const { sessionId, message, provider, model, workspace } = req.body as ChatRequestBody;

  // Validate inputs before opening the SSE stream
  if (!sessionId || !Types.ObjectId.isValid(sessionId)) {
    res.status(400).json({ error: 'A valid sessionId is required.' });
    return;
  }

  if (!message || !message.trim()) {
    res.status(400).json({ error: 'Message content cannot be empty.' });
    return;
  }

  const userId = new Types.ObjectId(req.user!.id);
  const session = await Session.findOne({ _id: sessionId, userId });
  if (!session) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }

  const targetProvider: ProviderId = provider || session.activeProvider;
  let userApiKey = req.header('x-pithra-api-key')?.trim() || undefined;

  // Fallback to encrypted API key stored on the user's account in MongoDB
  if (!userApiKey) {
    const userDoc = await User.findById(userId)
      .select('encryptedGeminiKey encryptedOpenrouterKey')
      .lean();
    const encrypted =
      targetProvider === 'gemini'
        ? userDoc?.encryptedGeminiKey
        : userDoc?.encryptedOpenrouterKey;
    if (encrypted) {
      try {
        userApiKey = decryptSecret(encrypted);
      } catch {
        userApiKey = undefined;
      }
    }
  }

  let adapter;
  try {
    adapter = getAdapter(targetProvider, userApiKey);
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'API key required for this provider.',
    });
    return;
  }

  // Configure headers for unbuffered real-time SSE streaming through reverse proxies
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  try {
    // 1. Handle mid-conversation model/provider switching if changed in UI
    let sessionDirty = false;
    if (provider && provider !== session.activeProvider) {
      session.activeProvider = provider;
      sessionDirty = true;
    }
    if (model && model !== session.activeModel) {
      session.activeModel = model;
      sessionDirty = true;
    }

    // Determine next sequential turn index for this session
    const lastTurn = await Turn.findOne({ sessionId: session._id })
      .sort({ turnIndex: -1 })
      .lean();
    const userTurnIndex = (lastTurn?.turnIndex ?? 0) + 1;
    const assistantTurnIndex = userTurnIndex + 1;

    // Auto-title the session from the first user prompt
    if (userTurnIndex === 1 && session.title === 'New Pithra Session') {
      session.title = message.trim().slice(0, 50);
      sessionDirty = true;
    }

    if (sessionDirty) {
      await session.save();
    }

    // 2. Stage 1 Pipeline: Offload large logs/code (>1,500 tokens) to MongoDB
    const offloadResult = await offloadArtifacts(session._id, message);

    if (offloadResult.wasOffloaded) {
      sendSSE(res, {
        type: 'status',
        step: 'offloading_artifact',
        detail: `Offloaded ${offloadResult.rawTokens.toLocaleString()} tokens to MongoDB (${offloadResult.finalTokens} tokens kept in prompt)`,
      });
    }

    // 2b. Enrich any YouTube URLs in the user's message with metadata + transcript
    let turnContent = offloadResult.processedContent;
    let turnTokens = offloadResult.finalTokens;
    const youtubeVideoIds = runtimeCfg.features.youtubeFetcherEnabled
      ? extractYouTubeVideoIds(message)
      : [];

    if (youtubeVideoIds.length > 0) {
      sendSSE(res, {
        type: 'status',
        step: 'fetching_youtube',
        detail: `Fetching metadata & transcript for ${youtubeVideoIds.length} YouTube video${youtubeVideoIds.length > 1 ? 's' : ''}...`,
      });

      const videoContexts = await Promise.all(
        youtubeVideoIds.map(async (id) => {
          try {
            const ctx = await fetchYouTubeVideoContext(id);
            adminTelemetry.recordYouTubeFetcher(true);
            return ctx;
          } catch (err) {
            adminTelemetry.recordYouTubeFetcher(false, err instanceof Error ? err.message : 'YouTube fetch error');
            throw err;
          }
        })
      );
      const ytBlock = formatYouTubeContextBlock(videoContexts);
      if (ytBlock) {
        turnContent = `${turnContent}\n\n${ytBlock}`;
        turnTokens = countTokens(turnContent);
      }
    }

    // 2c. Enrich any non-YouTube web URLs in the user's message
    const webUrls = runtimeCfg.features.webFetcherEnabled ? extractWebUrls(message) : [];
    if (webUrls.length > 0) {
      sendSSE(res, {
        type: 'status',
        step: 'fetching_web',
        detail: `Reading ${webUrls.length} web page${webUrls.length > 1 ? 's' : ''}...`,
      });

      const pageContexts = await Promise.all(
        webUrls.map(async (url) => {
          try {
            const ctx = await fetchWebPageContext(url);
            adminTelemetry.recordWebFetcher(true);
            return ctx;
          } catch (err) {
            adminTelemetry.recordWebFetcher(false, err instanceof Error ? err.message : 'Web fetch error');
            throw err;
          }
        })
      );
      const webBlock = formatWebPageContextBlock(pageContexts);
      if (webBlock) {
        turnContent = `${turnContent}\n\n${webBlock}`;
        turnTokens = countTokens(turnContent);
      }
    }

    // 2d. Auto-detect when live web search is needed (when no URLs were already pasted)
    const hasPastedUrls = youtubeVideoIds.length > 0 || webUrls.length > 0;
    if (runtimeCfg.features.webFetcherEnabled && !hasPastedUrls && shouldAutoSearchWeb(message)) {
      const searchQuery = message.replace(/https?:\/\/\S+/gi, '').trim().slice(0, 300);
      if (searchQuery) {
        sendSSE(res, {
          type: 'status',
          step: 'searching_web',
          detail: `Searching the web for "${searchQuery.slice(0, 60)}${searchQuery.length > 60 ? '...' : ''}"`,
        });

        try {
          const results = await searchWeb(searchQuery);
          adminTelemetry.recordWebFetcher(true);
          const searchBlock = formatWebSearchBlock(searchQuery, results);
          turnContent = `${turnContent}\n\n${searchBlock}`;
          turnTokens = countTokens(turnContent);
        } catch (err) {
          adminTelemetry.recordWebFetcher(false, err instanceof Error ? err.message : 'Web search error');
          const searchBlock = formatWebSearchBlock(
            searchQuery,
            [],
            err instanceof Error ? err.message : 'Unexpected search error'
          );
          turnContent = `${turnContent}\n\n${searchBlock}`;
          turnTokens = countTokens(turnContent);
        }
      }
    }

    // 3. Persist the canonical user turn
    await Turn.create({
      sessionId: session._id,
      turnIndex: userTurnIndex,
      role: 'user',
      content: turnContent,
      provider: session.activeProvider,
      model: session.activeModel,
      artifactIds: offloadResult.artifactIds,
      tokenCount: turnTokens,
      isCompacted: false,
    });

    // 4 & 5. Stage 2 Assembly + Execution Loop (supports sandbox code, automated checks, & MCP tools)
    const MAX_TOOL_ROUNDS = 3;
    let assembleResult = await assemblePrompt(session, undefined, workspace);
    let currentPayload = assembleResult.payload;
    let fullText = '';
    let adapterUsage = {
      promptTokens: 0,
      cachedTokens: 0,
      completionTokens: 0,
      naivePromptTokens: 0,
      savedTokens: 0,
    };

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      let roundText = '';
      const roundResult = await adapter.streamChat(currentPayload, (chunk) => {
        roundText += chunk;
        sendSSE(res, { type: 'token', text: chunk });
      });

      fullText = roundText || roundResult.fullText;
      adapterUsage = {
        promptTokens: adapterUsage.promptTokens + roundResult.usage.promptTokens,
        cachedTokens: adapterUsage.cachedTokens + roundResult.usage.cachedTokens,
        completionTokens: adapterUsage.completionTokens + roundResult.usage.completionTokens,
        naivePromptTokens: roundResult.usage.naivePromptTokens,
        savedTokens: roundResult.usage.savedTokens,
      };

      if (round >= MAX_TOOL_ROUNDS) break;

      const directiveResult = await executeHarnessDirectives(fullText, userId);
      if (!directiveResult.hasDirectives) break;

      sendSSE(res, {
        type: 'status',
        step: 'harness_tool',
        detail: directiveResult.steps.join(' • '),
      });

      // Append the assistant directive turn and tool feedback turn in-memory for the next round
      const baseIndex =
        currentPayload.tailTurns[currentPayload.tailTurns.length - 1]?.turnIndex ?? userTurnIndex;
      currentPayload = {
        ...currentPayload,
        tailTurns: [
          ...currentPayload.tailTurns,
          {
            turnIndex: baseIndex + 1,
            role: 'assistant',
            content: fullText,
            provider: session.activeProvider,
            model: session.activeModel,
            tokenCount: countTokens(fullText),
            isCompacted: false,
          },
          {
            turnIndex: baseIndex + 2,
            role: 'user',
            content: `${directiveResult.feedbackText}\n\nUse the tool/check results above to fix any issues or provide your final verified answer.`,
            tokenCount: countTokens(directiveResult.feedbackText),
            isCompacted: false,
          },
        ],
      };

      sendSSE(res, { type: 'token', text: '\n\n' });
    }

    // 6. Persist the assistant's response turn
    const completionTokens =
      adapterUsage.completionTokens > 0
        ? adapterUsage.completionTokens
        : countTokens(fullText);

    await Turn.create({
      sessionId: session._id,
      turnIndex: assistantTurnIndex,
      role: 'assistant',
      content: fullText,
      provider: session.activeProvider,
      model: session.activeModel,
      artifactIds: [],
      tokenCount: completionTokens,
      isCompacted: false,
    });

    // 7. Stage 3 Pipeline: Record exact token & dollar savings in MongoDB
    const telemetry = await recordTurnTelemetry({
      sessionId: session._id,
      model: session.activeModel,
      adapterUsage,
      estimatedAssembledTokens: assembleResult.estimatedAssembledTokens,
      naiveHistoryTokens: assembleResult.naiveHistoryTokens,
    });

    sendSSE(res, {
      type: 'usage',
      usage: telemetry.usage,
      cumulativeSavedPct: telemetry.cumulativeSavedPct,
    });

    if (workspace?.fileTree?.length) {
      const requestedPaths = extractRequestedFilePaths(fullText);
      if (requestedPaths.length > 0) {
        sendSSE(res, {
          type: 'file_request',
          paths: requestedPaths,
        });
      }

      const fileEdits = extractFileEditProposals(fullText);
      if (fileEdits.length > 0) {
        sendSSE(res, {
          type: 'file_edit_proposals',
          edits: fileEdits,
        });
      }
    }

    sendSSE(res, {
      type: 'done',
      turnIndex: assistantTurnIndex,
    });

    res.end();

    await cacheDel(`sessions:user:${req.user!.id}`, `session:${req.user!.id}:${session._id.toString()}`);

    // 8. Lane 2 Async Worker: Trigger background compaction without blocking the user
    void maybeRunCompaction(session._id, {
      apiKey: userApiKey,
      provider: session.activeProvider,
    });
  } catch (err) {
    console.error('[Pithra /api/chat] Stream error:', err);
    sendSSE(res, {
      type: 'error',
      message: err instanceof Error ? err.message : 'Unexpected harness error.',
    });
    res.end();
  }
});

export default router;