const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string; message?: string };
    return data.error || data.message || fallback;
  } catch {
    return fallback;
  }
}

export interface AdminOverview {
  users: {
    total: number;
    suspended: number;
    dau: number;
    wau: number;
    mau: number;
    recentSignups7d: number;
    authBreakdown: {
      email: number;
      google: number;
      github: number;
      openrouter: number;
    };
  };
  sessions: {
    total: number;
    active24h: number;
    active7d: number;
    totalTurns: number;
    totalArtifacts: number;
  };
  telemetry: {
    rawConversationTokens: number;
    actualSentTokens: number;
    cachedInputTokens: number;
    tokensSaved: number;
    savedPct: number;
    estimatedUsdSaved: number;
  };
}

export interface AdminUserItem {
  id: string;
  email: string | null;
  name: string;
  avatarUrl: string | null;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  authProviders: string[];
  hasGeminiKey: boolean;
  geminiKeyHint: string | null;
  hasOpenRouterKey: boolean;
  openrouterKeyHint: string | null;
  mcpServerCount: number;
  sessionCount: number;
  plan: {
    tier: 'free' | 'pro' | 'enterprise';
    tokenQuotaMonthly?: number | null;
    requestQuotaDaily?: number | null;
    stripeCustomerId?: string;
    stripeSubscriptionStatus: 'none' | 'active' | 'past_due' | 'canceled' | 'trialing';
  };
  lastActiveAt: string;
  createdAt: string;
}

export interface AdminUsersResponse {
  items: AdminUserItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AdminStorageResponse {
  artifacts: {
    count: number;
    rawTokens: number;
    summaryTokens: number;
    contentBytes: number;
  };
  turns: {
    count: number;
    totalTokens: number;
    contentBytes: number;
  };
  orphaned: {
    count: number;
    contentBytes: number;
  };
  topUsers: Array<{
    userId: string;
    email: string | null;
    name: string;
    artifactCount: number;
    rawTokens: number;
    contentBytes: number;
  }>;
}

export interface AdminHealthResponse {
  mongo: {
    status: string;
    pingMs: number | null;
  };
  redis: {
    status: string;
  };
  uptimeSeconds: number;
  compactor: {
    totalRuns: number;
    successes: number;
    failures: number;
    activeCount: number;
    lastRunAt?: string;
    lastError?: string;
  };
  tools: {
    webFetcherCalls: number;
    webFetcherErrors: number;
    youtubeFetcherCalls: number;
    youtubeFetcherErrors: number;
    mcpOAuthFailures: number;
    mcpToolErrors: number;
    sandboxRuns: number;
    sandboxErrors: number;
  };
  recentErrors: Array<{
    id: string;
    timestamp: string;
    source: string;
    message: string;
    path?: string;
    statusCode?: number;
  }>;
}

export interface AdminAnalyticsResponse {
  providerSplit: Array<{ provider: string; count: number }>;
  topModels: Array<{ provider: string; model: string; count: number }>;
  modelSwitching: {
    totalAssessedSessions: number;
    multiModelSessions: number;
    switchRatePct: number;
  };
  topMcpServers: Array<{
    name: string;
    url: string;
    connections: number;
    enabledCount: number;
  }>;
}

export interface RuntimeConfig {
  maintenanceMode: boolean;
  maintenanceBanner: string;
  features: {
    webFetcherEnabled: boolean;
    youtubeFetcherEnabled: boolean;
    mcpEnabled: boolean;
    sandboxEnabled: boolean;
    autoCompactionEnabled: boolean;
  };
  rateLimits: {
    authMaxPer15Min: number;
    chatMaxPerMin: number;
    sandboxMaxPerMin: number;
  };
  stripeStatus: {
    configured: boolean;
    webhookHealthy: boolean;
    lastWebhookAt?: string;
  };
  updatedAt: string;
}

export interface AdminAuditItem {
  id: string;
  adminId: string;
  adminEmail: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export async function fetchAdminOverview(): Promise<AdminOverview> {
  const res = await fetch(`${API_BASE}/api/admin/overview`, { credentials: 'include' });
  if (!res.ok) throw new Error(await readError(res, 'Failed to load overview'));
  return res.json();
}

export async function fetchAdminUsers(params: {
  q?: string;
  status?: string;
  provider?: string;
  tier?: string;
  page?: number;
}): Promise<AdminUsersResponse> {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.status) sp.set('status', params.status);
  if (params.provider) sp.set('provider', params.provider);
  if (params.tier) sp.set('tier', params.tier);
  if (params.page) sp.set('page', String(params.page));

  const res = await fetch(`${API_BASE}/api/admin/users?${sp.toString()}`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to load users'));
  return res.json();
}

export async function updateAdminUser(
  userId: string,
  payload: {
    status?: 'active' | 'suspended';
    role?: 'user' | 'admin';
    forceRevoke?: boolean;
    plan?: {
      tier?: 'free' | 'pro' | 'enterprise';
      tokenQuotaMonthly?: number | null;
      requestQuotaDaily?: number | null;
      stripeSubscriptionStatus?: 'none' | 'active' | 'past_due' | 'canceled' | 'trialing';
    };
  }
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/admin/users/${userId}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to update user'));
}

export async function deleteAdminUser(userId: string): Promise<{
  deleted: boolean;
  counts: { sessions: number; turns: number; artifacts: number };
}> {
  const res = await fetch(`${API_BASE}/api/admin/users/${userId}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to delete user'));
  return res.json();
}

export async function fetchAdminStorage(): Promise<AdminStorageResponse> {
  const res = await fetch(`${API_BASE}/api/admin/storage`, { credentials: 'include' });
  if (!res.ok) throw new Error(await readError(res, 'Failed to load storage stats'));
  return res.json();
}

export async function runAdminStorageCleanup(payload: {
  orphanedOnly?: boolean;
  olderThanDays?: number;
  dryRun?: boolean;
}): Promise<{
  dryRun: boolean;
  orphanedCount?: number;
  agedCount?: number;
  deletedOrphaned?: number;
  deletedAged?: number;
}> {
  const res = await fetch(`${API_BASE}/api/admin/storage/cleanup`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readError(res, 'Storage cleanup failed'));
  return res.json();
}

export async function fetchAdminHealth(): Promise<AdminHealthResponse> {
  const res = await fetch(`${API_BASE}/api/admin/health`, { credentials: 'include' });
  if (!res.ok) throw new Error(await readError(res, 'Failed to load system health'));
  return res.json();
}

export async function fetchAdminAnalytics(): Promise<AdminAnalyticsResponse> {
  const res = await fetch(`${API_BASE}/api/admin/analytics`, { credentials: 'include' });
  if (!res.ok) throw new Error(await readError(res, 'Failed to load analytics'));
  return res.json();
}

export async function fetchAdminConfig(): Promise<RuntimeConfig> {
  const res = await fetch(`${API_BASE}/api/admin/config`, { credentials: 'include' });
  if (!res.ok) throw new Error(await readError(res, 'Failed to load runtime config'));
  const data = (await res.json()) as { config: RuntimeConfig };
  return data.config;
}

export async function updateAdminConfig(
  patch: Partial<Omit<RuntimeConfig, 'updatedAt'>>
): Promise<RuntimeConfig> {
  const res = await fetch(`${API_BASE}/api/admin/config`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to update runtime config'));
  const data = (await res.json()) as { config: RuntimeConfig };
  return data.config;
}

export async function fetchAdminAudit(): Promise<AdminAuditItem[]> {
  const res = await fetch(`${API_BASE}/api/admin/audit`, { credentials: 'include' });
  if (!res.ok) throw new Error(await readError(res, 'Failed to load audit log'));
  const data = (await res.json()) as { items: AdminAuditItem[] };
  return data.items;
}

export async function sendAdminBroadcastEmail(payload: {
  subject: string;
  message: string;
  audience: 'all' | 'free' | 'pro' | 'enterprise';
  testOnly?: boolean;
}): Promise<{
  sent: number;
  failed: number;
  total: number;
  testOnly: boolean;
  provider?: string;
}> {
  const res = await fetch(`${API_BASE}/api/admin/email/broadcast`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readError(res, 'Failed to send broadcast email'));
  return res.json();
}
