import { createHash } from 'node:crypto';
import { LLMPort, ProviderId } from '../../shared/types';
import { GeminiAdapter } from '../adapters/geminiAdapter';
import { OpenRouterAdapter } from '../adapters/openrouterAdapter';

export type { LLMPort };

const MAX_CACHED_ADAPTERS = 100;
const adapterCache = new Map<string, LLMPort>();

function cacheKeyFor(providerId: ProviderId, apiKey: string): string {
  const digest = createHash('sha256').update(apiKey).digest('hex');
  return `${providerId}:${digest}`;
}

export function getAdapter(providerId: ProviderId, apiKey?: string): LLMPort {
  const trimmedKey = apiKey?.trim();
  if (!trimmedKey) {
    throw new Error(
      `API key required for provider "${providerId}". Please connect your API key in settings.`
    );
  }

  const key = cacheKeyFor(providerId, trimmedKey);
  const cached = adapterCache.get(key);
  if (cached) {
    return cached;
  }

  let adapter: LLMPort;
  switch (providerId) {
    case 'gemini':
      adapter = new GeminiAdapter(trimmedKey);
      break;
    case 'openrouter':
      adapter = new OpenRouterAdapter(trimmedKey);
      break;
    default:
      throw new Error(`Unsupported LLM provider: "${providerId}"`);
  }

  if (adapterCache.size >= MAX_CACHED_ADAPTERS) {
    const oldestKey = adapterCache.keys().next().value;
    if (oldestKey) {
      adapterCache.delete(oldestKey);
    }
  }
  adapterCache.set(key, adapter);

  return adapter;
}
