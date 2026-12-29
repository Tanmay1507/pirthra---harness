import { createHash } from 'node:crypto';
import { Router, Request, Response } from 'express';
import { decryptSecret } from '../../util/crypto';
import { cacheGetJson, cacheSetJson } from '../../util/redis';
import { User } from '../DB/User';

const router = Router();

export interface DiscoveredModel {
  id: string; // "<provider>:<modelId>"
  provider: 'gemini' | 'openrouter';
  label: string;
  contextLength?: number;
  isFree?: boolean;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const REDIS_MODEL_TTL_SEC = 300;
const openrouterCache = new Map<string, { models: DiscoveredModel[]; expiresAt: number }>();

function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex').slice(0, 24);
}

async function fetchGeminiModels(apiKey: string): Promise<DiscoveredModel[]> {
  const redisKey = `models:gemini:${hashKey(apiKey)}`;
  const cached = await cacheGetJson<DiscoveredModel[]>(redisKey);
  if (cached) return cached;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return [];

    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        displayName?: string;
        supportedGenerationMethods?: string[];
        inputTokenLimit?: number;
      }>;
    };

    const models = (data.models ?? [])
      .filter(
        (m) =>
          m.name &&
          m.supportedGenerationMethods?.includes('generateContent') &&
          !/embedding|aqa|imagen|veo/i.test(m.name)
      )
      .map((m) => {
        const shortName = m.name!.replace(/^models\//, '');
        return {
          id: `gemini:${shortName}` as const,
          provider: 'gemini' as const,
          label: m.displayName || shortName,
          contextLength: m.inputTokenLimit,
        };
      });

    if (models.length > 0) {
      await cacheSetJson(redisKey, models, REDIS_MODEL_TTL_SEC);
    }
    return models;
  } catch {
    return [];
  }
}

async function fetchOpenRouterModels(apiKey: string): Promise<DiscoveredModel[]> {
  const redisKey = `models:openrouter:${hashKey(apiKey)}`;
  const redisCached = await cacheGetJson<DiscoveredModel[]>(redisKey);
  if (redisCached) return redisCached;

  const cached = openrouterCache.get(apiKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.models;
  }

  try {
    // Verify the user's key is active before listing models
    const authRes = await fetch('https://openrouter.ai/api/v1/auth/key', {
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!authRes.ok) return [];

    const res = await fetch('https://openrouter.ai/api/v1/models', {
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) return [];

    const data = (await res.json()) as {
      data?: Array<{
        id?: string;
        name?: string;
        context_length?: number;
        pricing?: {
          prompt?: string;
          completion?: string;
        };
      }>;
    };

    const models = (data.data ?? [])
      .filter((m) => m.id && m.name)
      .map((m) => {
        const isFree =
          m.id!.endsWith(':free') ||
          (m.pricing?.prompt === '0' && m.pricing?.completion === '0');
        return {
          id: `openrouter:${m.id!}`,
          provider: 'openrouter' as const,
          label: m.name!,
          contextLength: m.context_length,
          ...(isFree ? { isFree: true } : {}),
        };
      })
      .sort((a, b) => Number(Boolean(b.isFree)) - Number(Boolean(a.isFree)));

    if (models.length > 0) {
      openrouterCache.set(apiKey, { models, expiresAt: Date.now() + CACHE_TTL_MS });
      await cacheSetJson(redisKey, models, REDIS_MODEL_TTL_SEC);
    }
    return models;
  } catch {
    return [];
  }
}

/**
 * GET /api/models
 * Dynamically discovers active models only for providers where the user has a valid key.
 */
router.get('/', async (req: Request, res: Response): Promise<void> => {
  const headerGemini = req.header('x-pithra-gemini-key')?.trim();
  const headerOpenRouter = req.header('x-pithra-openrouter-key')?.trim();

  const user = await User.findById(req.user!.id)
    .select('encryptedGeminiKey encryptedOpenrouterKey')
    .lean();

  let geminiKey = headerGemini || undefined;
  if (!geminiKey && user?.encryptedGeminiKey) {
    try {
      geminiKey = decryptSecret(user.encryptedGeminiKey);
    } catch {
      geminiKey = undefined;
    }
  }

  let openrouterKey = headerOpenRouter || undefined;
  if (!openrouterKey && user?.encryptedOpenrouterKey) {
    try {
      openrouterKey = decryptSecret(user.encryptedOpenrouterKey);
    } catch {
      openrouterKey = undefined;
    }
  }

  const tasks: Array<Promise<DiscoveredModel[]>> = [];
  if (geminiKey) tasks.push(fetchGeminiModels(geminiKey));
  if (openrouterKey) tasks.push(fetchOpenRouterModels(openrouterKey));

  const groups = await Promise.all(tasks);
  res.json({ models: groups.flat() });
});

export default router;
