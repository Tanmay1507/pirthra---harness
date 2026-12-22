import { Router, Request, Response } from 'express';
import { User } from '../DB/User';
import { encryptSecret, maskSecret } from '../../util/crypto';

const router = Router();

/**
 * GET /api/keys
 * Returns masked key status for the authenticated user (never returns raw keys).
 */
router.get('/', async (req: Request, res: Response): Promise<void> => {
  const user = await User.findById(req.user!.id)
    .select('encryptedGeminiKey geminiKeyHint encryptedOpenrouterKey openrouterKeyHint')
    .lean();

  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  res.json({
    hasGeminiKey: Boolean(user.encryptedGeminiKey),
    geminiKeyHint: user.geminiKeyHint || '',
    hasOpenRouterKey: Boolean(user.encryptedOpenrouterKey),
    openrouterKeyHint: user.openrouterKeyHint || '',
  });
});

/**
 * PUT /api/keys
 * Saves, updates, or clears the authenticated user's encrypted API keys in MongoDB.
 * Pass an empty string to clear a key; omit a field to leave it unchanged.
 */
router.put('/', async (req: Request, res: Response): Promise<void> => {
  const { geminiKey, openrouterKey } = req.body as {
    geminiKey?: string;
    openrouterKey?: string;
  };

  const update: Record<string, unknown> = {};
  const unset: Record<string, unknown> = {};

  if (typeof geminiKey === 'string') {
    const trimmed = geminiKey.trim();
    if (trimmed) {
      update.encryptedGeminiKey = encryptSecret(trimmed);
      update.geminiKeyHint = maskSecret(trimmed);
    } else {
      unset.encryptedGeminiKey = 1;
      unset.geminiKeyHint = 1;
    }
  }

  if (typeof openrouterKey === 'string') {
    const trimmed = openrouterKey.trim();
    if (trimmed) {
      update.encryptedOpenrouterKey = encryptSecret(trimmed);
      update.openrouterKeyHint = maskSecret(trimmed);
    } else {
      unset.encryptedOpenrouterKey = 1;
      unset.openrouterKeyHint = 1;
    }
  }

  const ops: Record<string, unknown> = {};
  if (Object.keys(update).length > 0) ops.$set = update;
  if (Object.keys(unset).length > 0) ops.$unset = unset;

  const updated =
    Object.keys(ops).length > 0
      ? await User.findByIdAndUpdate(req.user!.id, ops, { new: true })
          .select('encryptedGeminiKey geminiKeyHint encryptedOpenrouterKey openrouterKeyHint')
          .lean()
      : await User.findById(req.user!.id)
          .select('encryptedGeminiKey geminiKeyHint encryptedOpenrouterKey openrouterKeyHint')
          .lean();

  if (!updated) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  res.json({
    hasGeminiKey: Boolean(updated.encryptedGeminiKey),
    geminiKeyHint: updated.geminiKeyHint || '',
    hasOpenRouterKey: Boolean(updated.encryptedOpenrouterKey),
    openrouterKeyHint: updated.openrouterKeyHint || '',
  });
});

export default router;
