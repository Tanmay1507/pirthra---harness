import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { ActiveEntity, ProviderId, WorkingMemory } from '../../shared/types';
import { Session } from '../DB/Session';
import { Turn } from '../DB/turn';
import { Artifact } from '../DB/Artifact';
import { User } from '../DB/User';
import { decryptSecret } from '../../util/crypto';
import { cacheDel, cacheWrap } from '../../util/redis';
import { maybeRunCompaction } from '../Engine/compactorWorker';
import { requireEnv } from '../../util/env';

const router = Router();

/**
 * GET /api/sessions
 * Lists recent sessions for the sidebar navigation.
 */
router.get('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = new Types.ObjectId(req.user!.id);
    const sessions = await cacheWrap(`sessions:user:${req.user!.id}`, 60, () =>
      Session.find({ userId })
        .select('title activeProvider activeModel metrics updatedAt createdAt')
        .sort({ updatedAt: -1 })
        .limit(50)
        .lean()
    );

    res.json({ sessions });
  } catch (err) {
    console.error('[Pithra /api/sessions GET] Error:', err);
    res.status(500).json({ error: 'Failed to fetch sessions.' });
  }
});

const ALLOWED_PROVIDERS = new Set<ProviderId>(['gemini', 'openrouter']);

function sanitizeStringArray(val: unknown, maxItems = 50, maxLen = 300): string[] | undefined {
  if (!Array.isArray(val)) return undefined;
  return val
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .slice(0, maxItems)
    .map((s) => s.trim().slice(0, maxLen));
}

function sanitizeActiveEntities(val: unknown, maxItems = 50): ActiveEntity[] | undefined {
  if (!Array.isArray(val)) return undefined;
  return val
    .filter(
      (item): item is ActiveEntity =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as ActiveEntity).name === 'string' &&
        typeof (item as ActiveEntity).summary === 'string'
    )
    .slice(0, maxItems)
    .map((item) => ({
      name: item.name.trim().slice(0, 120),
      summary: item.summary.trim().slice(0, 500),
    }))
    .filter((item) => item.name.length > 0);
}

/**
 * POST /api/sessions
 * Creates a new conversation session with optional initial model or goal.
 */
router.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      title,
      provider = 'gemini',
      model = requireEnv('DEFAULT_MODEL'),
      goal = '',
    } = req.body as {
      title?: string;
      provider?: ProviderId;
      model?: string;
      goal?: string;
    };

    if (!ALLOWED_PROVIDERS.has(provider)) {
      res.status(400).json({ error: 'Invalid provider.' });
      return;
    }
    if (typeof model !== 'string' || !model.trim() || model.length > 128) {
      res.status(400).json({ error: 'Invalid model identifier.' });
      return;
    }
    if (typeof goal !== 'string' || goal.length > 2000) {
      res.status(400).json({ error: 'Goal must be a string <= 2000 chars.' });
      return;
    }

    const userId = new Types.ObjectId(req.user!.id);
    const session = await Session.create({
      userId,
      title: (typeof title === 'string' ? title.trim().slice(0, 120) : '') || 'New Pithra Session',
      activeProvider: provider,
      activeModel: model.trim(),
      workingMemory: {
        goal: goal.trim(),
        decisions: [],
        constraints: [],
        activeEntities: [],
      },
    });

    await cacheDel(`sessions:user:${req.user!.id}`);
    res.status(201).json({ session });
  } catch (err) {
    console.error('[Pithra /api/sessions POST] Error:', err);
    res.status(500).json({ error: 'Failed to create session.' });
  }
});

/**
 * GET /api/sessions/:id
 * Loads full session state (WorkingMemory, Checkpoint, Metrics) + chronological Turns.
 */
router.get('/:id', async (req: Request<{id: string}>, res: Response): Promise<void> => {
  const { id } = req.params;

  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Invalid session ID.' });
    return;
  }

  try {
    const userId = new Types.ObjectId(req.user!.id);
    const data = await cacheWrap(`session:${req.user!.id}:${id}`, 120, async () => {
      const session = await Session.findOne({ _id: id, userId }).lean();
      if (!session) return null;

      const turns = await Turn.find({ sessionId: session._id })
        .sort({ turnIndex: 1 })
        .lean();

      return { session, turns };
    });

    if (!data) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }

    res.json(data);
  } catch (err) {
    console.error('[Pithra /api/sessions/:id GET] Error:', err);
    res.status(500).json({ error: 'Failed to load session details.' });
  }
});

/**
 * PATCH /api/sessions/:id/memory
 * Persists user edits to WorkingMemory (or model/provider updates) from the Inspector sidebar.
 */
router.patch('/:id/memory', async (req: Request<{id: string}>, res: Response): Promise<void> => {
  const { id } = req.params;

  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Invalid session ID.' });
    return;
  }

  try {
    const { workingMemory, activeProvider, activeModel, title } = req.body as {
      workingMemory?: Partial<WorkingMemory>;
      activeProvider?: ProviderId;
      activeModel?: string;
      title?: string;
    };

    const userId = new Types.ObjectId(req.user!.id);
    const session = await Session.findOne({ _id: id, userId });
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }

    if (workingMemory && typeof workingMemory === 'object') {
      const decisions = sanitizeStringArray(workingMemory.decisions);
      const constraints = sanitizeStringArray(workingMemory.constraints);
      const activeEntities = sanitizeActiveEntities(workingMemory.activeEntities);
      session.workingMemory = {
        goal:
          typeof workingMemory.goal === 'string'
            ? workingMemory.goal.slice(0, 2000)
            : session.workingMemory.goal,
        decisions: decisions ?? session.workingMemory.decisions,
        constraints: constraints ?? session.workingMemory.constraints,
        activeEntities: activeEntities ?? session.workingMemory.activeEntities,
      };
    }

    if (activeProvider !== undefined) {
      if (!ALLOWED_PROVIDERS.has(activeProvider)) {
        res.status(400).json({ error: 'Invalid provider.' });
        return;
      }
      session.activeProvider = activeProvider;
    }
    if (activeModel !== undefined) {
      if (typeof activeModel !== 'string' || !activeModel.trim() || activeModel.length > 128) {
        res.status(400).json({ error: 'Invalid model identifier.' });
        return;
      }
      session.activeModel = activeModel.trim();
    }
    if (typeof title === 'string' && title.trim()) {
      session.title = title.trim().slice(0, 120);
    }

    await session.save();
    await cacheDel(`sessions:user:${req.user!.id}`, `session:${req.user!.id}:${id}`);

    res.json({ session });
  } catch (err) {
    console.error('[Pithra /api/sessions/:id/memory PATCH] Error:', err);
    res.status(500).json({ error: 'Failed to update session memory.' });
  }
});

/**
 * POST /api/sessions/:id/compact
 * Manually triggers Lane 2 compaction regardless of the 4,000-token threshold.
 */
router.post('/:id/compact', async (req: Request<{id: string}>, res: Response): Promise<void> => {
  const { id } = req.params;

  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Invalid session ID.' });
    return;
  }

  try {
    const userId = new Types.ObjectId(req.user!.id);
    const session = await Session.findOne({ _id: id, userId }).select('activeProvider').lean();
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }

    let userApiKey = req.header('x-pithra-api-key')?.trim() || undefined;
    if (!userApiKey) {
      const userDoc = await User.findById(userId)
        .select('encryptedGeminiKey encryptedOpenrouterKey')
        .lean();
      const encrypted =
        session.activeProvider === 'gemini'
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

    if (!userApiKey) {
      res.status(401).json({
        error: 'API key required for compaction. Please connect your API key in settings.',
      });
      return;
    }

    const result = await maybeRunCompaction(id, {
      force: true,
      apiKey: userApiKey,
      provider: session.activeProvider,
    });

    if (!result.compacted) {
      res.status(200).json({
        compacted: false,
        message: result.reason ?? 'Nothing to compact yet.',
      });
      return;
    }

    const updatedSession = await Session.findById(id).lean();
    await cacheDel(`sessions:user:${req.user!.id}`, `session:${req.user!.id}:${id}`);
    res.json({
      compacted: true,
      checkpointIndex: result.checkpointIndex,
      workingMemory: result.workingMemory,
      session: updatedSession,
    });
  } catch (err) {
    console.error('[Pithra /api/sessions/:id/compact POST] Error:', err);
    res.status(500).json({ error: 'Manual compaction failed.' });
  }
});

/**
 * POST /api/sessions/:id/rewind
 * Deletes turns from `fromTurnIndex` onward so the user can edit & resend an earlier prompt.
 */
router.post('/:id/rewind', async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  const { id } = req.params;
  const { fromTurnIndex } = req.body as { fromTurnIndex?: number };

  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Invalid session ID.' });
    return;
  }

  if (typeof fromTurnIndex !== 'number' || !Number.isInteger(fromTurnIndex) || fromTurnIndex < 1) {
    res.status(400).json({ error: 'Valid fromTurnIndex (>= 1) is required.' });
    return;
  }

  try {
    const objectId = new Types.ObjectId(id);
    const userId = new Types.ObjectId(req.user!.id);
    const session = await Session.findOne({ _id: objectId, userId });
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }

    await Turn.deleteMany({ sessionId: objectId, turnIndex: { $gte: fromTurnIndex } });

    if ((session.latestCheckpoint?.compactedUpToTurnIndex ?? 0) >= fromTurnIndex) {
      session.latestCheckpoint = {
        summary: '',
        compactedUpToTurnIndex: 0,
        updatedAt: new Date(),
      };
      await session.save();
    }

    await cacheDel(`sessions:user:${req.user!.id}`, `session:${req.user!.id}:${id}`);
    res.json({ ok: true });
  } catch (err) {
    console.error('[Pithra /api/sessions/:id/rewind POST] Error:', err);
    res.status(500).json({ error: 'Failed to rewind session.' });
  }
});

/**
 * DELETE /api/sessions/:id
 * Deletes a session and cascades cleanup to its turns and offloaded artifacts.
 */
router.delete('/:id', async (req: Request<{id: string}>, res: Response): Promise<void> => {
  const { id } = req.params;

  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Invalid session ID.' });
    return;
  }

  try {
    const objectId = new Types.ObjectId(id);
    const userId = new Types.ObjectId(req.user!.id);
    const deleted = await Session.findOneAndDelete({ _id: objectId, userId });

    if (!deleted) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }

    await Promise.all([
      Turn.deleteMany({ sessionId: objectId }),
      Artifact.deleteMany({ sessionId: objectId }),
      cacheDel(`sessions:user:${req.user!.id}`, `session:${req.user!.id}:${id}`),
    ]);

    res.json({ deleted: true, sessionId: id });
  } catch (err) {
    console.error('[Pithra /api/sessions/:id DELETE] Error:', err);
    res.status(500).json({ error: 'Failed to delete session.' });
  }
});

export default router;