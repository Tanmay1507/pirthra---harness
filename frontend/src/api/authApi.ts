const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export interface AuthUserProfile {
  id: string;
  email?: string;
  name: string;
  avatarUrl?: string;
  hasOpenRouter?: boolean;
  role?: 'user' | 'admin';
  status?: 'active' | 'suspended';
  plan?: {
    tier: 'free' | 'pro' | 'enterprise';
    tokenQuotaMonthly?: number;
    requestQuotaDaily?: number;
    stripeSubscriptionStatus?: 'none' | 'active' | 'past_due' | 'canceled' | 'trialing';
  };
}

export interface HealthStatus {
  status: string;
  maintenanceMode?: boolean;
  maintenanceBanner?: string;
}

export async function fetchHealthStatus(): Promise<HealthStatus> {
  const res = await fetch(`${API_BASE}/api/health`, { credentials: 'include' });
  if (!res.ok) return { status: 'error' };
  return (await res.json()) as HealthStatus;
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string; message?: string };
    return data.error || data.message || fallback;
  } catch {
    return fallback;
  }
}

export async function getCurrentUser(
  signal?: AbortSignal
): Promise<AuthUserProfile | null> {
  const res = await fetch(`${API_BASE}/api/auth/me`, {
    credentials: 'include',
    signal,
  });
  if (!res.ok) {
    throw new Error(await readError(res, `Failed to verify session (${res.status})`));
  }
  const data = (await res.json()) as { user: AuthUserProfile | null };
  return data.user ?? null;
}

export async function signupWithEmail(input: {
  name?: string;
  email: string;
  password: string;
}): Promise<AuthUserProfile> {
  const res = await fetch(`${API_BASE}/api/auth/signup`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(await readError(res, `Sign up failed (${res.status})`));
  }
  const data = (await res.json()) as { user: AuthUserProfile };
  return data.user;
}

export async function loginWithEmail(input: {
  email: string;
  password: string;
}): Promise<AuthUserProfile> {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(await readError(res, `Sign in failed (${res.status})`));
  }
  const data = (await res.json()) as { user: AuthUserProfile };
  return data.user;
}

export async function loginWithOpenRouterKey(
  apiKey: string
): Promise<AuthUserProfile> {
  const res = await fetch(`${API_BASE}/api/auth/openrouter`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey }),
  });
  if (!res.ok) {
    throw new Error(await readError(res, `OpenRouter sign-in failed (${res.status})`));
  }
  const data = (await res.json()) as { user: AuthUserProfile };
  return data.user;
}

export async function logout(): Promise<void> {
  await fetch(`${API_BASE}/api/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  });
}

export function startGoogleOAuth(): void {
  window.location.assign(`${API_BASE}/api/auth/google`);
}

export function startGitHubOAuth(): void {
  window.location.assign(`${API_BASE}/api/auth/github`);
}
