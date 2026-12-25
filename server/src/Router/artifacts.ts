import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import { Artifact } from '../DB/Artifact';
import { Session } from '../DB/Session';
import { cacheGetJson, cacheSetJson } from '../../util/redis';

const router = Router();

/**
 * GET /api/artifacts/:id
 * Returns the full raw content of an offloaded artifact if the authenticated user owns its session.
 */
router.get('/:id', async (req: Request<{ id: string }>, res: Response): Promise<void> => {
  const { id } = req.params;

  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ error: 'Invalid artifact ID.' });
    return;
  }

  try {
    const cacheKey = `artifact:${req.user!.id}:${id}`;
    const cached = await cacheGetJson<Record<string, unknown>>(cacheKey);
    if (cached) {
      res.json({ artifact: cached });
      return;
    }

    const artifact = await Artifact.findById(id).lean();
    if (!artifact) {
      res.status(404).json({ error: 'Artifact not found.' });
      return;
    }

    const userId = new Types.ObjectId(req.user!.id);
    const session = await Session.findOne({ _id: artifact.sessionId, userId })
      .select('_id')
      .lean();

    if (!session) {
      res.status(404).json({ error: 'Artifact not found.' });
      return;
    }

    const payload = {
      id: artifact._id.toString(),
      sessionId: artifact.sessionId.toString(),
      label: artifact.label,
      mimeType: artifact.mimeType,
      rawContent: artifact.rawContent,
      compactSummary: artifact.compactSummary,
      rawTokens: artifact.rawTokens,
      summaryTokens: artifact.summaryTokens,
      createdAt: artifact.createdAt,
    };

    await cacheSetJson(cacheKey, payload, 3600);
    res.json({ artifact: payload });
  } catch (err) {
    console.error('[Pithra /api/artifacts/:id GET] Error:', err);
    res.status(500).json({ error: 'Failed to load artifact.' });
  }
});

export default router;
