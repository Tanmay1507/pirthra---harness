import Redis from 'ioredis';

let client: Redis | null = null;
let ready = false;
let warnedMissing = false;

/**
 * Initializes the optional Redis client when REDIS_URL is configured.
 * If REDIS_URL is omitted or Redis is unreachable, caching degrades gracefully to pass-through.
 */
export function initRedis(): void {
  const url = process.env.REDIS_URL?.trim();
  if (!url) {
    if (!warnedMissing) {
      warnedMissing = true;
      console.warn('⚠️ REDIS_URL is not set — Redis response caching is disabled.');
    }
    return;
  }

  if (client) return;

  client = new Redis(url, {
    maxRetriesPerRequest: 1,
    enableReadyCheck: true,
    lazyConnect: false,
    retryStrategy(times) {
      if (times > 5) return null;
      return Math.min(times * 500, 3000);
    },
  });

  client.on('ready', () => {
    ready = true;
    console.log('✅ Redis Connected for response caching');
  });

  client.on('error', (err) => {
    ready = false;
    console.warn(`[Pithra Redis] Error: ${err.message}`);
  });

  client.on('close', () => {
    ready = false;
  });
}

export function isRedisReady(): boolean {
  return Boolean(client && ready);
}

export async function cacheGetJson<T>(key: string): Promise<T | null> {
  if (!client || !ready) return null;
  try {
    const raw = await client.get(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function cacheSetJson(
  key: string,
  value: unknown,
  ttlSeconds: number
): Promise<void> {
  if (!client || !ready) return;
  try {
    await client.set(key, JSON.stringify(value), 'EX', Math.max(1, Math.floor(ttlSeconds)));
  } catch {
    // Ignore transient cache write errors
  }
}

export async function cacheDel(...keys: string[]): Promise<void> {
  if (!client || !ready || keys.length === 0) return;
  try {
    await client.del(...keys);
  } catch {
    // Ignore transient cache invalidation errors
  }
}

export async function cacheWrap<T>(
  key: string,
  ttlSeconds: number,
  loader: () => Promise<T>
): Promise<T> {
  const cached = await cacheGetJson<T>(key);
  if (cached !== null) {
    return cached;
  }
  const fresh = await loader();
  await cacheSetJson(key, fresh, ttlSeconds);
  return fresh;
}
