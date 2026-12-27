import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { requireEnv } from '../../util/env';
import { IUser, User } from '../DB/User';

export const AUTH_COOKIE_NAME = 'pithra_session';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface AuthUser {
  id: string;
  email?: string;
  name: string;
  iat?: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      userRecord?: Pick<IUser, '_id' | 'role' | 'status' | 'tokenRevokedAfter' | 'lastActiveAt' | 'plan' | 'email'>;
    }
  }
}

interface TokenPayload extends AuthUser {
  exp: number;
  iat: number;
}

function getAuthSecret(): string {
  return requireEnv('AUTH_SECRET');
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

export function isAdminEmail(email?: string): boolean {
  if (!email) return false;
  const raw = process.env.ADMIN_EMAILS || '';
  if (!raw.trim()) return false;
  const list = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

export function signAuthToken(user: AuthUser): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = {
    ...user,
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = createHmac('sha256', getAuthSecret())
    .update(encodedPayload)
    .digest();
  return `${encodedPayload}.${base64UrlEncode(signature)}`;
}

export function verifyAuthToken(token: string): AuthUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) return null;

  const expectedSig = createHmac('sha256', getAuthSecret())
    .update(encodedPayload)
    .digest();
  const actualSig = Buffer.from(
    encodedSig.replace(/-/g, '+').replace(/_/g, '/'),
    'base64'
  );

  if (expectedSig.length !== actualSig.length) return null;
  if (!timingSafeEqual(expectedSig, actualSig)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as TokenPayload;
    if (!parsed.id || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return {
      id: parsed.id,
      email: parsed.email,
      name: parsed.name || 'Pithra User',
      iat: parsed.iat,
    };
  } catch {
    return null;
  }
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function extractAuthUser(req: Request): AuthUser | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[AUTH_COOKIE_NAME];
  if (cookieToken) {
    const user = verifyAuthToken(cookieToken);
    if (user) return user;
  }

  const authHeader = req.header('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) {
      return verifyAuthToken(bearer);
    }
  }

  return null;
}

export function setAuthCookie(res: Response, user: AuthUser): void {
  const token = signAuthToken(user);
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: TOKEN_TTL_SECONDS * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
}

const LAST_ACTIVE_THROTTLE_MS = 5 * 60 * 1000;

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = extractAuthUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  try {
    const dbUser = await User.findById(user.id)
      .select('role status tokenRevokedAfter lastActiveAt plan email')
      .lean();

    if (!dbUser) {
      clearAuthCookie(res);
      res.status(401).json({ error: 'Account not found. Please sign in again.' });
      return;
    }

    if (dbUser.status === 'suspended') {
      clearAuthCookie(res);
      res.status(403).json({ error: 'Your account has been suspended. Contact support.' });
      return;
    }

    if (dbUser.tokenRevokedAfter) {
      const revokedAtSec = Math.floor(new Date(dbUser.tokenRevokedAfter).getTime() / 1000);
      if (!user.iat || user.iat < revokedAtSec) {
        clearAuthCookie(res);
        res.status(401).json({ error: 'Session revoked. Please sign in again.' });
        return;
      }
    }

    // Auto-promote if email is listed in ADMIN_EMAILS env var
    const effectiveRole = dbUser.role === 'admin' || isAdminEmail(dbUser.email) ? 'admin' : 'user';
    if (effectiveRole === 'admin' && dbUser.role !== 'admin') {
      void User.updateOne({ _id: dbUser._id }, { $set: { role: 'admin' } }).catch(() => {});
    }

    // Throttled lastActiveAt update for DAU/WAU/MAU telemetry
    const now = Date.now();
    const lastActiveMs = dbUser.lastActiveAt ? new Date(dbUser.lastActiveAt).getTime() : 0;
    if (now - lastActiveMs > LAST_ACTIVE_THROTTLE_MS) {
      void User.updateOne({ _id: dbUser._id }, { $set: { lastActiveAt: new Date(now) } }).catch(() => {});
    }

    req.user = user;
    req.userRecord = {
      ...dbUser,
      role: effectiveRole,
    };
    next();
  } catch (err) {
    console.error('[Pithra requireAuth] Error:', err);
    res.status(500).json({ error: 'Authentication verification failed.' });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user || req.userRecord?.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  next();
}
