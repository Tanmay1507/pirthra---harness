import { NextFunction, Request, Response } from 'express';
import { AUTH_COOKIE_NAME, parseCookieHeader } from './auth';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Sets baseline HTTP security headers on every response.
 */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');

  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  next();
}

function getAllowedOrigins(req: Request): Set<string> {
  const allowed = new Set<string>();
  for (const raw of [process.env.FRONTEND_URL, process.env.BACKEND_URL]) {
    if (!raw?.trim()) continue;
    try {
      allowed.add(new URL(raw.trim()).origin);
    } catch {
      // Ignore malformed env URL
    }
  }

  const host = req.get('host');
  if (host) {
    const proto = req.protocol || 'http';
    allowed.add(`${proto}://${host}`);
  }

  return allowed;
}

/**
 * Defense-in-depth CSRF protection for cookie-authenticated state-changing requests.
 */
export function csrfOriginCheck(req: Request, res: Response, next: NextFunction): void {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const authHeader = req.header('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    next();
    return;
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  if (!cookies[AUTH_COOKIE_NAME]) {
    next();
    return;
  }

  const secFetchSite = req.header('sec-fetch-site')?.toLowerCase();
  if (secFetchSite === 'cross-site') {
    res.status(403).json({ error: 'Cross-site request blocked.' });
    return;
  }

  const originHeader = req.header('origin');
  const refererHeader = req.header('referer');
  const candidate = originHeader || refererHeader;

  if (candidate) {
    let candidateOrigin: string;
    try {
      candidateOrigin = new URL(candidate).origin;
    } catch {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const allowed = getAllowedOrigins(req);
    if (!allowed.has(candidateOrigin)) {
      res.status(403).json({ error: 'Cross-origin state-changing request blocked.' });
      return;
    }
  }

  next();
}
