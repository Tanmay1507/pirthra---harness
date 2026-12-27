import { NextFunction, Request, Response } from 'express';

interface RateBucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  getMax?: () => number;
  message?: string;
}

/**
 * Lightweight in-memory sliding-window rate limiter keyed by user ID (when authenticated) or IP.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, RateBucket>();

  const pruneTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.max(options.windowMs, 60_000));
  pruneTimer.unref?.();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.user?.id ? `user:${req.user.id}` : `ip:${req.ip || 'unknown'}`;
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    const effectiveMax = Math.max(1, options.getMax ? options.getMax() : options.max);
    if (existing.count >= effectiveMax) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: options.message || 'Too many requests. Please slow down and try again shortly.',
      });
      return;
    }

    existing.count += 1;
    next();
  };
}
