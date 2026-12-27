import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router, Request, Response } from 'express';
import { HydratedDocument } from 'mongoose';
import { User, IUser } from '../DB/User';
import {
  clearAuthCookie,
  extractAuthUser,
  isAdminEmail,
  parseCookieHeader,
  setAuthCookie,
} from '../middleware/auth';
import { requireEnv } from '../../util/env';

const scryptAsync = promisify(scrypt);
const router = Router();

const OAUTH_STATE_COOKIE = 'pithra_oauth_state';

function getFrontendUrl(): string {
  return requireEnv('FRONTEND_URL').replace(/\/$/, '');
}

function toPublicUser(user: IUser) {
  const effectiveRole = user.role === 'admin' || isAdminEmail(user.email) ? 'admin' : 'user';
  return {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    hasOpenRouter: Boolean(user.openrouterKeyHash),
    role: effectiveRole,
    status: user.status || 'active',
    plan: user.plan || { tier: 'free', stripeSubscriptionStatus: 'none' },
  };
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  if (keyBuf.length !== derived.length) return false;
  return timingSafeEqual(keyBuf, derived);
}

function redirectWithAuthError(res: Response, message: string): void {
  const url = new URL(getFrontendUrl());
  url.searchParams.set('auth_error', message);
  res.redirect(url.toString());
}

/**
 * GET /api/auth/me
 * Returns the currently authenticated user, or { user: null }.
 */
router.get('/me', async (req: Request, res: Response): Promise<void> => {
  const authUser = extractAuthUser(req);
  if (!authUser) {
    res.json({ user: null });
    return;
  }

  try {
    const user = await User.findById(authUser.id).lean();
    if (!user || user.status === 'suspended') {
      clearAuthCookie(res);
      res.json({ user: null });
      return;
    }
    if (user.tokenRevokedAfter) {
      const revokedAtSec = Math.floor(new Date(user.tokenRevokedAfter).getTime() / 1000);
      if (!authUser.iat || authUser.iat < revokedAtSec) {
        clearAuthCookie(res);
        res.json({ user: null });
        return;
      }
    }
    res.json({ user: toPublicUser(user as IUser) });
  } catch (err) {
    console.error('[Pithra /api/auth/me] Error:', err);
    res.status(500).json({ error: 'Failed to load user profile.' });
  }
});

/**
 * POST /api/auth/signup
 * Creates a new account with email + password.
 */
router.post('/signup', async (req: Request, res: Response): Promise<void> => {
  const { name, email, password } = req.body as {
    name?: string;
    email?: string;
    password?: string;
  };

  const normalizedEmail = email?.trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  if (!password || password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }

  try {
    const existing = await User.findOne({ email: normalizedEmail }).lean();
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const displayName = name?.trim() || normalizedEmail.split('@')[0];

    const user = await User.create({
      email: normalizedEmail,
      name: displayName,
      passwordHash,
    });

    setAuthCookie(res, {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
    });

    res.status(201).json({ user: toPublicUser(user) });
  } catch (err) {
    console.error('[Pithra /api/auth/signup] Error:', err);
    res.status(500).json({ error: 'Failed to create account.' });
  }
});

/**
 * POST /api/auth/login
 * Signs in with email + password.
 */
router.post('/login', async (req: Request, res: Response): Promise<void> => {
  const { email, password } = req.body as {
    email?: string;
    password?: string;
  };

  const normalizedEmail = email?.trim().toLowerCase();
  if (!normalizedEmail || !password || password.length > 128) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }

  try {
    const user = await User.findOne({ email: normalizedEmail });
    if (!user || !user.passwordHash) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (user.status === 'suspended') {
      res.status(403).json({ error: 'Your account has been suspended. Contact support.' });
      return;
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    setAuthCookie(res, {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
    });

    res.json({ user: toPublicUser(user) });
  } catch (err) {
    console.error('[Pithra /api/auth/login] Error:', err);
    res.status(500).json({ error: 'Failed to sign in.' });
  }
});

/**
 * POST /api/auth/logout
 * Clears the HttpOnly session cookie and revokes active tokens server-side.
 */
router.post('/logout', async (req: Request, res: Response): Promise<void> => {
  const authUser = extractAuthUser(req);
  if (authUser) {
    await User.updateOne(
      { _id: authUser.id },
      { $set: { tokenRevokedAfter: new Date() } }
    ).catch(() => {});
  }
  clearAuthCookie(res);
  res.json({ ok: true });
});

/**
 * POST /api/auth/openrouter
 * Authenticates (or links) a user via a one-way SHA-256 hash of their OpenRouter PKCE key.
 * The raw OpenRouter API key is never stored in MongoDB.
 */
router.post('/openrouter', async (req: Request, res: Response): Promise<void> => {
  const { apiKey } = req.body as { apiKey?: string };
  const trimmed = apiKey?.trim();
  if (!trimmed) {
    res.status(400).json({ error: 'OpenRouter API key is required.' });
    return;
  }

  // Verify the API key with OpenRouter before issuing a session
  try {
    const verifyRes = await fetch('https://openrouter.ai/api/v1/auth/key', {
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${trimmed}` },
    });
    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Invalid or revoked OpenRouter API key.' });
      return;
    }
  } catch {
    res.status(502).json({ error: 'Unable to verify OpenRouter API key. Please try again.' });
    return;
  }

  const keyHash = createHash('sha256').update(trimmed).digest('hex');

  try {
    const currentAuth = extractAuthUser(req);
    let user: HydratedDocument<IUser> | null = null;

    if (currentAuth) {
      const existingOwner = await User.findOne({ openrouterKeyHash: keyHash }).select('_id').lean();
      if (existingOwner && existingOwner._id.toString() !== currentAuth.id) {
        res.status(409).json({ error: 'This OpenRouter key is already linked to another account.' });
        return;
      }
      user = await User.findById(currentAuth.id);
      if (user && !user.openrouterKeyHash) {
        user.openrouterKeyHash = keyHash;
        await user.save();
      }
    }

    if (!user) {
      user = await User.findOne({ openrouterKeyHash: keyHash });
    }

    if (!user) {
      user = await User.create({
        name: 'OpenRouter User',
        openrouterKeyHash: keyHash,
      });
    }

    setAuthCookie(res, {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
    });

    res.json({ user: toPublicUser(user) });
  } catch (err) {
    console.error('[Pithra /api/auth/openrouter] Error:', err);
    res.status(500).json({ error: 'Failed to sign in with OpenRouter.' });
  }
});

/**
 * GET /api/auth/google
 * Starts Google OAuth 2.0 Authorization Code flow.
 */
router.get('/google', (_req: Request, res: Response): void => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    redirectWithAuthError(
      res,
      'Google OAuth is not configured on the server (missing GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).'
    );
    return;
  }

  const state = randomBytes(24).toString('hex');
  res.cookie(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 10 * 60 * 1000,
    path: '/',
  });

  const redirectUri = requireEnv('GOOGLE_CALLBACK_URL');

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('prompt', 'select_account');

  res.redirect(authUrl.toString());
});

/**
 * GET /api/auth/google/callback
 * Exchanges Google authorization code for profile and creates a session.
 */
router.get('/google/callback', async (req: Request, res: Response): Promise<void> => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const cookies = parseCookieHeader(req.headers.cookie);
  const expectedState = cookies[OAUTH_STATE_COOKIE];

  res.clearCookie(OAUTH_STATE_COOKIE, { path: '/' });

  if (!code || !state || !expectedState || state !== expectedState) {
    redirectWithAuthError(res, 'Google login failed: invalid OAuth state.');
    return;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    redirectWithAuthError(res, 'Google OAuth is not configured on the server.');
    return;
  }

  const redirectUri = requireEnv('GOOGLE_CALLBACK_URL');

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      redirectWithAuthError(res, 'Google token exchange failed.');
      return;
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      redirectWithAuthError(res, 'Google did not return an access token.');
      return;
    }

    const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!profileRes.ok) {
      redirectWithAuthError(res, 'Failed to fetch Google user profile.');
      return;
    }

    const profile = (await profileRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!profile.sub) {
      redirectWithAuthError(res, 'Google profile did not include a user ID.');
      return;
    }

    const normalizedEmail =
      profile.email_verified === true ? profile.email?.trim().toLowerCase() : undefined;
    let user = await User.findOne({
      $or: [
        { googleId: profile.sub },
        ...(normalizedEmail ? [{ email: normalizedEmail }] : []),
      ],
    });

    if (!user) {
      user = await User.create({
        googleId: profile.sub,
        email: normalizedEmail,
        name: profile.name?.trim() || normalizedEmail?.split('@')[0] || 'Google User',
        avatarUrl: profile.picture,
      });
    } else {
      let dirty = false;
      if (!user.googleId) {
        user.googleId = profile.sub;
        dirty = true;
      }
      if (!user.avatarUrl && profile.picture) {
        user.avatarUrl = profile.picture;
        dirty = true;
      }
      if (dirty) await user.save();
    }

    setAuthCookie(res, {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
    });

    res.redirect(getFrontendUrl());
  } catch (err) {
    console.error('[Pithra /api/auth/google/callback] Error:', err);
    redirectWithAuthError(res, 'Unexpected error during Google sign-in.');
  }
});

/**
 * GET /api/auth/github
 * Starts GitHub OAuth flow.
 */
router.get('/github', (_req: Request, res: Response): void => {
  const clientId = process.env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    redirectWithAuthError(
      res,
      'GitHub OAuth is not configured on the server (missing GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET).'
    );
    return;
  }

  const state = randomBytes(24).toString('hex');
  res.cookie(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 10 * 60 * 1000,
    path: '/',
  });

  const redirectUri = requireEnv('GITHUB_CALLBACK_URL');

  const authUrl = new URL('https://github.com/login/oauth/authorize');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('scope', 'read:user user:email');
  authUrl.searchParams.set('state', state);

  res.redirect(authUrl.toString());
});

/**
 * GET /api/auth/github/callback
 * Exchanges GitHub code for profile + primary verified email and creates a session.
 */
router.get('/github/callback', async (req: Request, res: Response): Promise<void> => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const cookies = parseCookieHeader(req.headers.cookie);
  const expectedState = cookies[OAUTH_STATE_COOKIE];

  res.clearCookie(OAUTH_STATE_COOKIE, { path: '/' });

  if (!code || !state || !expectedState || state !== expectedState) {
    redirectWithAuthError(res, 'GitHub login failed: invalid OAuth state.');
    return;
  }

  const clientId = process.env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    redirectWithAuthError(res, 'GitHub OAuth is not configured on the server.');
    return;
  }

  const redirectUri = requireEnv('GITHUB_CALLBACK_URL');

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });

    if (!tokenRes.ok) {
      redirectWithAuthError(res, 'GitHub token exchange failed.');
      return;
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      redirectWithAuthError(res, 'GitHub did not return an access token.');
      return;
    }

    const ghHeaders = {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Pithra-App',
    };

    const profileRes = await fetch('https://api.github.com/user', { headers: ghHeaders });
    if (!profileRes.ok) {
      redirectWithAuthError(res, 'Failed to fetch GitHub user profile.');
      return;
    }

    const profile = (await profileRes.json()) as {
      id?: number;
      login?: string;
      name?: string;
      email?: string | null;
      avatar_url?: string;
    };

    if (!profile.id) {
      redirectWithAuthError(res, 'GitHub profile did not include a user ID.');
      return;
    }

    let primaryEmail: string | undefined;
    const emailsRes = await fetch('https://api.github.com/user/emails', {
      headers: ghHeaders,
    });
    if (emailsRes.ok) {
      const emails = (await emailsRes.json()) as Array<{
        email: string;
        primary: boolean;
        verified: boolean;
      }>;
      const best =
        emails.find((e) => e.primary && e.verified) ||
        emails.find((e) => e.verified);
      primaryEmail = best?.email?.trim().toLowerCase();
    }

    const githubId = String(profile.id);
    let user = await User.findOne({
      $or: [
        { githubId },
        ...(primaryEmail ? [{ email: primaryEmail }] : []),
      ],
    });

    if (!user) {
      user = await User.create({
        githubId,
        email: primaryEmail,
        name: profile.name?.trim() || profile.login || 'GitHub User',
        avatarUrl: profile.avatar_url,
      });
    } else {
      let dirty = false;
      if (!user.githubId) {
        user.githubId = githubId;
        dirty = true;
      }
      if (!user.avatarUrl && profile.avatar_url) {
        user.avatarUrl = profile.avatar_url;
        dirty = true;
      }
      if (dirty) await user.save();
    }

    setAuthCookie(res, {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
    });

    res.redirect(getFrontendUrl());
  } catch (err) {
    console.error('[Pithra /api/auth/github/callback] Error:', err);
    redirectWithAuthError(res, 'Unexpected error during GitHub sign-in.');
  }
});

export default router;
