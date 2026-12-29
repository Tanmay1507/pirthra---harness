import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  CreditCard,
  Database,
  HardDrive,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Search,
  Send,
  Server,
  Shield,
  Sliders,
  Trash2,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  deleteAdminUser,
  fetchAdminAnalytics,
  fetchAdminAudit,
  fetchAdminConfig,
  fetchAdminHealth,
  fetchAdminOverview,
  fetchAdminStorage,
  fetchAdminUsers,
  runAdminStorageCleanup,
  sendAdminBroadcastEmail,
  updateAdminConfig,
  updateAdminUser,
  type AdminAnalyticsResponse,
  type AdminAuditItem,
  type AdminHealthResponse,
  type AdminOverview,
  type AdminStorageResponse,
  type AdminUserItem,
  type RuntimeConfig,
} from '../api/adminApi';
import { PithraLogo } from './PithraLogo';

type AdminTab = 'overview' | 'users' | 'storage' | 'health' | 'controls' | 'email';

interface AdminDashboardProps {
  onBackToApp: () => void;
  currentUserId: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function AdminDashboard({ onBackToApp, currentUserId }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalyticsResponse | null>(null);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [userTotal, setUserTotal] = useState(0);
  const [userPage, setUserPage] = useState(1);
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('');
  const [userTierFilter, setUserTierFilter] = useState('');
  const [broadcastSubject, setBroadcastSubject] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastAudience, setBroadcastAudience] = useState<'all' | 'free' | 'pro' | 'enterprise'>('all');
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);
  const [editingPlanUser, setEditingPlanUser] = useState<AdminUserItem | null>(null);

  const [storage, setStorage] = useState<AdminStorageResponse | null>(null);
  const [cleanupDays, setCleanupDays] = useState(90);
  const [health, setHealth] = useState<AdminHealthResponse | null>(null);
  const [config, setConfig] = useState<RuntimeConfig | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminAuditItem[]>([]);

  const loadTab = useCallback(
    async (tab: AdminTab) => {
      setLoading(true);
      setError(null);
      try {
        if (tab === 'overview') {
          const [ov, an] = await Promise.all([fetchAdminOverview(), fetchAdminAnalytics()]);
          setOverview(ov);
          setAnalytics(an);
        } else if (tab === 'users') {
          const res = await fetchAdminUsers({
            q: userSearch,
            status: userStatusFilter,
            tier: userTierFilter,
            page: userPage,
          });
          setUsers(res.items);
          setUserTotal(res.pagination.total);
        } else if (tab === 'storage') {
          const st = await fetchAdminStorage();
          setStorage(st);
        } else if (tab === 'health') {
          const [hl, an] = await Promise.all([fetchAdminHealth(), fetchAdminAnalytics()]);
          setHealth(hl);
          setAnalytics(an);
        } else if (tab === 'controls') {
          const [cfg, aud] = await Promise.all([fetchAdminConfig(), fetchAdminAudit()]);
          setConfig(cfg);
          setAuditLogs(aud);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load admin data');
      } finally {
        setLoading(false);
      }
    },
    [userSearch, userStatusFilter, userTierFilter, userPage]
  );

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) {
        void loadTab(activeTab);
      }
    });
    return () => {
      active = false;
    };
  }, [activeTab, loadTab]);

  const handleToggleSuspend = async (u: AdminUserItem) => {
    const nextStatus = u.status === 'suspended' ? 'active' : 'suspended';
    try {
      await updateAdminUser(u.id, { status: nextStatus });
      setNotice(`User ${u.email || u.name} is now ${nextStatus}.`);
      void loadTab('users');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const handleToggleRole = async (u: AdminUserItem) => {
    const nextRole = u.role === 'admin' ? 'user' : 'admin';
    try {
      await updateAdminUser(u.id, { role: nextRole });
      setNotice(`Updated ${u.email || u.name} role to ${nextRole}.`);
      void loadTab('users');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Role update failed');
    }
  };

  const handleForceRevoke = async (u: AdminUserItem) => {
    try {
      await updateAdminUser(u.id, { forceRevoke: true });
      setNotice(`Revoked active sessions for ${u.email || u.name}.`);
      void loadTab('users');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Revoke failed');
    }
  };

  const handleDeleteUser = async (u: AdminUserItem) => {
    if (!window.confirm(`Permanently delete ${u.email || u.name} and all their sessions, turns, and artifacts?`)) {
      return;
    }
    try {
      const res = await deleteAdminUser(u.id);
      setNotice(
        `Deleted user (${res.counts.sessions} sessions, ${res.counts.turns} turns, ${res.counts.artifacts} artifacts).`
      );
      void loadTab('users');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const handleCleanup = async (orphanedOnly: boolean, dryRun: boolean) => {
    try {
      const res = await runAdminStorageCleanup({
        orphanedOnly,
        olderThanDays: orphanedOnly ? undefined : cleanupDays,
        dryRun,
      });
      if (dryRun) {
        setNotice(
          `Dry run: ${res.orphanedCount ?? 0} orphaned artifacts` +
            (orphanedOnly ? '.' : `, ${res.agedCount ?? 0} artifacts older than ${cleanupDays}d.`)
        );
      } else {
        setNotice(
          `Cleaned ${res.deletedOrphaned ?? 0} orphaned and ${res.deletedAged ?? 0} aged artifacts.`
        );
        void loadTab('storage');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cleanup failed');
    }
  };

  const handleSaveConfig = async (patch: Partial<Omit<RuntimeConfig, 'updatedAt'>>) => {
    try {
      const updated = await updateAdminConfig(patch);
      setConfig(updated);
      setNotice('Runtime configuration saved.');
      const aud = await fetchAdminAudit();
      setAuditLogs(aud);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save config');
    }
  };

  return (
    <div className="min-h-dvh bg-zinc-50 text-zinc-900 dark:bg-[#141416] dark:text-zinc-100 flex flex-col">
      {/* Header */}
      <header className="h-13 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToApp}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to App</span>
          </button>
          <div className="flex items-center gap-2">
            <PithraLogo className="w-5 h-3.5" />
            <span className="text-sm font-semibold">Pithra Admin Console</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadTab(activeTab)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </header>

      {/* Tabs */}
      <nav className="border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] px-4 sm:px-6 flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'overview', label: 'Overview & Telemetry', icon: Zap },
            { id: 'users', label: 'Users & Plans', icon: Users },
            { id: 'storage', label: 'Storage & Artifacts', icon: HardDrive },
            { id: 'health', label: 'System & Tools', icon: Activity },
            { id: 'controls', label: 'Controls & Audit', icon: Sliders },
            { id: 'email', label: 'Email Broadcast', icon: Mail },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Alerts */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 space-y-2">
        {error && (
          <div className="px-3.5 py-2.5 rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200 text-xs flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="underline ml-3 cursor-pointer">
              Dismiss
            </button>
          </div>
        )}
        {notice && (
          <div className="px-3.5 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200 text-xs flex items-center justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="underline ml-3 cursor-pointer">
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Content */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 flex-1 space-y-6">
        {activeTab === 'overview' && overview && (
          <>
            {/* Top KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b]">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Active Users (DAU / WAU / MAU)</div>
                <div className="mt-1.5 text-xl font-semibold font-mono">
                  {overview.users.dau} / {overview.users.wau} / {overview.users.mau}
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">
                  {overview.users.total} total · {overview.users.recentSignups7d} new (7d) ·{' '}
                  {overview.users.suspended} suspended
                </div>
              </div>

              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b]">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Sessions & Turns</div>
                <div className="mt-1.5 text-xl font-semibold font-mono">
                  {overview.sessions.total.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">
                  {overview.sessions.active24h} active (24h) · {overview.sessions.totalTurns.toLocaleString()} turns
                </div>
              </div>

              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b]">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Tokens Saved (Compaction + Cache)</div>
                <div className="mt-1.5 text-xl font-semibold font-mono text-emerald-600 dark:text-emerald-400">
                  {overview.telemetry.tokensSaved.toLocaleString()} ({overview.telemetry.savedPct}%)
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">
                  Est. \${overview.telemetry.estimatedUsdSaved.toFixed(2)} USD saved
                </div>
              </div>

              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b]">
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Cached Input / Sent Tokens</div>
                <div className="mt-1.5 text-xl font-semibold font-mono">
                  {overview.telemetry.cachedInputTokens.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">
                  of {overview.telemetry.actualSentTokens.toLocaleString()} sent (raw:{' '}
                  {overview.telemetry.rawConversationTokens.toLocaleString()})
                </div>
              </div>
            </div>

            {/* Signups by Auth Method & Model Switching */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Users by Auth Method
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {Object.entries(overview.users.authBreakdown).map(([method, count]) => (
                    <div
                      key={method}
                      className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800"
                    >
                      <div className="text-[11px] text-zinc-500 capitalize">{method}</div>
                      <div className="text-lg font-semibold font-mono mt-0.5">{count}</div>
                    </div>
                  ))}
                </div>
              </div>

              {analytics && (
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] space-y-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Provider Split & Mid-Thread Switching
                  </h2>
                  <div className="flex flex-wrap items-center gap-3">
                    {analytics.providerSplit.map((p) => (
                      <div
                        key={p.provider}
                        className="px-3 py-2 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800 text-xs"
                      >
                        <span className="font-medium capitalize">{p.provider}:</span>{' '}
                        <span className="font-mono font-semibold">{p.count}</span>
                      </div>
                    ))}
                    <div className="px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
                      Mid-thread switches: <span className="font-mono font-semibold">{analytics.modelSwitching.switchRatePct}%</span>{' '}
                      ({analytics.modelSwitching.multiModelSessions}/{analytics.modelSwitching.totalAssessedSessions})
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Top Models */}
            {analytics && (
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Top Active Models
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {analytics.topModels.map((m) => (
                    <div
                      key={`${m.provider}:${m.model}`}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/60 dark:border-zinc-800 text-xs"
                    >
                      <span className="truncate font-mono">
                        <span className="text-zinc-400">{m.provider}:</span>
                        {m.model}
                      </span>
                      <span className="font-mono font-semibold ml-2 shrink-0">{m.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'users' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => {
                    setUserPage(1);
                    setUserSearch(e.target.value);
                  }}
                  placeholder="Search email or name..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
              <select
                value={userStatusFilter}
                onChange={(e) => {
                  setUserPage(1);
                  setUserStatusFilter(e.target.value);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] text-xs"
              >
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
              <select
                value={userTierFilter}
                onChange={(e) => {
                  setUserPage(1);
                  setUserTierFilter(e.target.value);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] text-xs"
              >
                <option value="">All Plans</option>
                <option value="free">Free</option>
                <option value="pro">Pro</option>
                <option value="enterprise">Enterprise</option>
              </select>
              <span className="text-xs text-zinc-500 ml-auto">{userTotal} users</span>
            </div>

            {/* Users Table */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">User</th>
                    <th className="py-2.5 px-3 font-medium">Auth</th>
                    <th className="py-2.5 px-3 font-medium">BYOK Keys</th>
                    <th className="py-2.5 px-3 font-medium">Sessions</th>
                    <th className="py-2.5 px-3 font-medium">Plan</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-900/40">
                      <td className="py-2.5 px-3">
                        <div className="font-medium flex items-center gap-1.5">
                          <span>{u.name}</span>
                          {u.role === 'admin' && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-semibold">
                              ADMIN
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500">{u.email || 'No email'}</div>
                        <div className="text-[10px] text-zinc-400">
                          Active: {new Date(u.lastActiveAt).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1">
                          {u.authProviders.map((p) => (
                            <span
                              key={p}
                              className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-[10px] capitalize"
                            >
                              {p}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        <div className="flex flex-col gap-0.5">
                          <span className={u.hasGeminiKey ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-400'}>
                            <KeyRound className="w-3 h-3 inline mr-1" />
                            Gemini: {u.hasGeminiKey ? u.geminiKeyHint || 'Connected' : '—'}
                          </span>
                          <span className={u.hasOpenRouterKey ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-400'}>
                            <KeyRound className="w-3 h-3 inline mr-1" />
                            OR: {u.hasOpenRouterKey ? u.openrouterKeyHint || 'Connected' : '—'}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono">{u.sessionCount}</td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => setEditingPlanUser(u)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 capitalize cursor-pointer"
                        >
                          <CreditCard className="w-3 h-3" />
                          {u.plan?.tier || 'free'}
                        </button>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                            u.status === 'suspended'
                              ? 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title={u.role === 'admin' ? 'Demote to user' : 'Promote to admin'}
                            disabled={u.id === currentUserId}
                            onClick={() => void handleToggleRole(u)}
                            className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
                          >
                            <Shield className="w-3.5 h-3.5 text-zinc-500" />
                          </button>
                          <button
                            type="button"
                            title="Force-revoke active sessions"
                            onClick={() => void handleForceRevoke(u)}
                            className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            <LogOut className="w-3.5 h-3.5 text-amber-500" />
                          </button>
                          <button
                            type="button"
                            title={u.status === 'suspended' ? 'Activate user' : 'Suspend user'}
                            disabled={u.id === currentUserId}
                            onClick={() => void handleToggleSuspend(u)}
                            className="p-1.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5 text-orange-500" />
                          </button>
                          <button
                            type="button"
                            title="Delete user & all data"
                            disabled={u.id === currentUserId}
                            onClick={() => void handleDeleteUser(u)}
                            className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-red-500" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'storage' && storage && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b]">
                <div className="text-xs text-zinc-500">Artifacts Collection</div>
                <div className="mt-1 text-xl font-semibold font-mono">
                  {formatBytes(storage.artifacts.contentBytes)}
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">
                  {storage.artifacts.count.toLocaleString()} artifacts · {storage.artifacts.rawTokens.toLocaleString()} raw tokens
                </div>
              </div>
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b]">
                <div className="text-xs text-zinc-500">Turns Collection</div>
                <div className="mt-1 text-xl font-semibold font-mono">
                  {formatBytes(storage.turns.contentBytes)}
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">
                  {storage.turns.count.toLocaleString()} turns · {storage.turns.totalTokens.toLocaleString()} tokens
                </div>
              </div>
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b]">
                <div className="text-xs text-zinc-500">Orphaned Artifacts</div>
                <div className="mt-1 text-xl font-semibold font-mono text-amber-600 dark:text-amber-400">
                  {storage.orphaned.count.toLocaleString()}
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">
                  {formatBytes(storage.orphaned.contentBytes)} reclaimable
                </div>
              </div>
            </div>

            {/* Cleanup Controls */}
            <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold">Artifact Cleanup:</span>
              <button
                type="button"
                onClick={() => void handleCleanup(true, true)}
                className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Dry-run Orphaned
              </button>
              <button
                type="button"
                onClick={() => void handleCleanup(true, false)}
                className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs hover:bg-amber-700 cursor-pointer"
              >
                Purge Orphaned
              </button>
              <div className="flex items-center gap-2 ml-auto">
                <span className="text-xs text-zinc-500">Older than (days):</span>
                <input
                  type="number"
                  min={7}
                  value={cleanupDays}
                  onChange={(e) => setCleanupDays(Math.max(1, Number(e.target.value) || 90))}
                  className="w-16 px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-transparent text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => void handleCleanup(false, true)}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  Dry-run Aged
                </button>
                <button
                  type="button"
                  onClick={() => void handleCleanup(false, false)}
                  className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs hover:bg-red-700 cursor-pointer"
                >
                  Purge Aged
                </button>
              </div>
            </div>

            {/* Top Storage Users */}
            <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Top Storage Consumers
              </h3>
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs">
                {storage.topUsers.map((u) => (
                  <div key={u.userId} className="py-2 flex items-center justify-between">
                    <div>
                      <span className="font-medium">{u.name}</span>{' '}
                      <span className="text-zinc-500">({u.email || u.userId})</span>
                    </div>
                    <div className="font-mono text-zinc-600 dark:text-zinc-300">
                      {u.artifactCount} artifacts · {formatBytes(u.contentBytes)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'health' && health && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b]">
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  <Database className="w-3.5 h-3.5" /> MongoDB
                </div>
                <div className="mt-1 text-lg font-semibold flex items-center gap-2">
                  <CheckCircle2
                    className={`w-4 h-4 ${
                      health.mongo.status === 'connected' ? 'text-emerald-500' : 'text-red-500'
                    }`}
                  />
                  <span className="capitalize">{health.mongo.status}</span>
                  {health.mongo.pingMs !== null && (
                    <span className="text-xs font-mono text-zinc-500">({health.mongo.pingMs}ms)</span>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b]">
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  <Server className="w-3.5 h-3.5" /> Redis & Uptime
                </div>
                <div className="mt-1 text-lg font-semibold capitalize">
                  Redis: {health.redis.status}
                </div>
                <div className="text-[11px] text-zinc-500 font-mono">
                  Uptime: {formatUptime(health.uptimeSeconds)}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b]">
                <div className="text-xs text-zinc-500">Compactor Worker (Lane 2)</div>
                <div className="mt-1 text-lg font-semibold font-mono">
                  {health.compactor.successes}/{health.compactor.totalRuns} ok
                </div>
                <div className="text-[11px] text-zinc-500">
                  Active: {health.compactor.activeCount} · Failures: {health.compactor.failures}
                </div>
              </div>
            </div>

            {/* Tool & MCP Reliability */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5" /> Tool & Fetcher Reliability
                </h3>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60">
                    <div className="text-zinc-500">Web Fetcher</div>
                    <div className="font-mono font-semibold">
                      {health.tools.webFetcherCalls} calls · {health.tools.webFetcherErrors} errors
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60">
                    <div className="text-zinc-500">YouTube Fetcher</div>
                    <div className="font-mono font-semibold">
                      {health.tools.youtubeFetcherCalls} calls · {health.tools.youtubeFetcherErrors} errors
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60">
                    <div className="text-zinc-500">MCP Errors</div>
                    <div className="font-mono font-semibold">
                      {health.tools.mcpToolErrors} tool · {health.tools.mcpOAuthFailures} OAuth
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60">
                    <div className="text-zinc-500">Sandbox Runs</div>
                    <div className="font-mono font-semibold">
                      {health.tools.sandboxRuns} runs · {health.tools.sandboxErrors} errors
                    </div>
                  </div>
                </div>
              </div>

              {analytics && (
                <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Most-Connected MCP Servers
                  </h3>
                  {analytics.topMcpServers.length === 0 ? (
                    <div className="text-xs text-zinc-500">No MCP servers connected yet.</div>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      {analytics.topMcpServers.map((s) => (
                        <div key={`${s.name}:${s.url}`} className="flex items-center justify-between">
                          <span className="truncate font-medium">{s.name}</span>
                          <span className="font-mono text-zinc-500 shrink-0 ml-2">
                            {s.connections} ({s.enabledCount} enabled)
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Recent Errors */}
            <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> Recent 5xx / Worker Errors
              </h3>
              {health.recentErrors.length === 0 ? (
                <div className="text-xs text-zinc-500">No recent errors recorded since server boot.</div>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-y-auto text-xs font-mono">
                  {health.recentErrors.map((e) => (
                    <div
                      key={e.id}
                      className="p-2 rounded bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/70 dark:border-zinc-800"
                    >
                      <span className="text-zinc-400">{new Date(e.timestamp).toLocaleTimeString()}</span>{' '}
                      <span className="text-amber-600 dark:text-amber-400">[{e.source}]</span>{' '}
                      <span>{e.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'controls' && config && (
          <div className="space-y-4">
            {/* Maintenance Mode & Feature Flags */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Maintenance & Feature Toggles
                </h3>
                <label className="flex items-center justify-between text-xs cursor-pointer">
                  <span className="font-medium">Maintenance Mode (pauses /api/chat for non-admins)</span>
                  <input
                    type="checkbox"
                    checked={config.maintenanceMode}
                    onChange={(e) =>
                      void handleSaveConfig({ maintenanceMode: e.target.checked })
                    }
                    className="accent-emerald-600"
                  />
                </label>
                <input
                  type="text"
                  value={config.maintenanceBanner}
                  onChange={(e) =>
                    setConfig({ ...config, maintenanceBanner: e.target.value })
                  }
                  onBlur={() =>
                    void handleSaveConfig({ maintenanceBanner: config.maintenanceBanner })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-xs"
                  placeholder="Maintenance banner message..."
                />

                <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                  {(
                    [
                      ['webFetcherEnabled', 'Web Fetcher & Auto Search'],
                      ['youtubeFetcherEnabled', 'YouTube Transcript Fetcher'],
                      ['mcpEnabled', 'MCP Tool Execution'],
                      ['sandboxEnabled', 'Sandbox Code Runner'],
                      ['autoCompactionEnabled', 'Lane 2 Auto-Compaction'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center justify-between text-xs cursor-pointer">
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={config.features[key]}
                        onChange={(e) =>
                          void handleSaveConfig({
                            features: { ...config.features, [key]: e.target.checked },
                          })
                        }
                        className="accent-emerald-600"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Rate Limits & Stripe Status */}
              <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] space-y-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Dynamic Rate Limits
                </h3>
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="text-zinc-500 block">Auth / 15m</span>
                    <input
                      type="number"
                      min={1}
                      value={config.rateLimits.authMaxPer15Min}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          rateLimits: {
                            ...config.rateLimits,
                            authMaxPer15Min: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                      className="w-full px-2 py-1.5 rounded border border-zinc-200 dark:border-zinc-800 bg-transparent font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-500 block">Chat / min</span>
                    <input
                      type="number"
                      min={1}
                      value={config.rateLimits.chatMaxPerMin}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          rateLimits: {
                            ...config.rateLimits,
                            chatMaxPerMin: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                      className="w-full px-2 py-1.5 rounded border border-zinc-200 dark:border-zinc-800 bg-transparent font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-zinc-500 block">Sandbox / min</span>
                    <input
                      type="number"
                      min={1}
                      value={config.rateLimits.sandboxMaxPerMin}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          rateLimits: {
                            ...config.rateLimits,
                            sandboxMaxPerMin: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                      className="w-full px-2 py-1.5 rounded border border-zinc-200 dark:border-zinc-800 bg-transparent font-mono"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveConfig({ rateLimits: config.rateLimits })}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 cursor-pointer"
                >
                  Save Rate Limits
                </button>

                <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 text-xs space-y-1">
                  <div className="font-semibold text-zinc-500 uppercase tracking-wider">
                    Stripe & Monetization Status
                  </div>
                  <div>
                    Configured:{' '}
                    <span className="font-mono">
                      {config.stripeStatus.configured ? 'Yes (STRIPE_SECRET_KEY set)' : 'Strict BYOK (No Stripe key)'}
                    </span>
                  </div>
                  <div>
                    Webhook Health:{' '}
                    <span className="font-mono">
                      {config.stripeStatus.webhookHealthy ? 'Healthy' : 'Degraded'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Audit Log */}
            <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Recent Admin Audit Log
              </h3>
              <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs max-h-64 overflow-y-auto">
                {auditLogs.map((log) => (
                  <div key={log.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                        {log.action}
                      </span>{' '}
                      <span className="text-zinc-500">
                        by {log.adminEmail || log.adminId} · {log.targetType}
                        {log.targetId ? `:${log.targetId}` : ''}
                      </span>
                    </div>
                    <span className="text-[11px] text-zinc-400 font-mono shrink-0">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Email Broadcast Tab */}
        {activeTab === 'email' && (
          <div className="max-w-2xl rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <Mail className="w-4 h-4 text-emerald-500" />
                <span>Send Custom Email to Users</span>
              </h2>
              <p className="text-xs text-zinc-500">
                Send a branded announcement or acknowledgment email to all active users with an email address (suspended accounts are automatically skipped).
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-medium text-zinc-700 dark:text-zinc-300">Audience</span>
                <select
                  value={broadcastAudience}
                  onChange={(e) =>
                    setBroadcastAudience(
                      e.target.value as 'all' | 'free' | 'pro' | 'enterprise'
                    )
                  }
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                >
                  <option value="all">All active users</option>
                  <option value="free">Free tier users</option>
                  <option value="pro">Pro tier users</option>
                  <option value="enterprise">Enterprise tier users</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-zinc-700 dark:text-zinc-300">Subject</span>
                <input
                  type="text"
                  maxLength={160}
                  value={broadcastSubject}
                  onChange={(e) => setBroadcastSubject(e.target.value)}
                  placeholder="e.g. New model support & Pithra updates"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-zinc-900 dark:text-zinc-100"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-zinc-700 dark:text-zinc-300">Message</span>
                <textarea
                  rows={7}
                  maxLength={10000}
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  placeholder="Write your message here. Blank lines separate paragraphs."
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-zinc-900 dark:text-zinc-100 resize-y"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSendingBroadcast || !broadcastSubject.trim() || !broadcastMessage.trim()}
                onClick={async () => {
                  setError(null);
                  setNotice(null);
                  setIsSendingBroadcast(true);
                  try {
                    const res = await sendAdminBroadcastEmail({
                      subject: broadcastSubject.trim(),
                      message: broadcastMessage.trim(),
                      audience: broadcastAudience,
                      testOnly: true,
                    });
                    setNotice(`Test email sent to your admin inbox via ${res.provider || 'email'}.`);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Failed to send test email.');
                  } finally {
                    setIsSendingBroadcast(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Send Test to Me</span>
              </button>

              <button
                type="button"
                disabled={isSendingBroadcast || !broadcastSubject.trim() || !broadcastMessage.trim()}
                onClick={async () => {
                  const ok = window.confirm(
                    `Send "${broadcastSubject.trim()}" to ${broadcastAudience === 'all' ? 'all active users' : `${broadcastAudience} tier users`}?`
                  );
                  if (!ok) return;
                  setError(null);
                  setNotice(null);
                  setIsSendingBroadcast(true);
                  try {
                    const res = await sendAdminBroadcastEmail({
                      subject: broadcastSubject.trim(),
                      message: broadcastMessage.trim(),
                      audience: broadcastAudience,
                      testOnly: false,
                    });
                    setNotice(
                      `Broadcast finished (${res.provider || 'email'}): ${res.sent} sent, ${res.failed} failed out of ${res.total} users.`
                    );
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Failed to send broadcast email.');
                  } finally {
                    setIsSendingBroadcast(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isSendingBroadcast ? 'Sending...' : 'Send to Users'}</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Plan & Quota Override Modal */}
      {editingPlanUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#18181b] p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                Plan & Quotas — {editingPlanUser.email || editingPlanUser.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingPlanUser(null)}
                className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-zinc-500">Subscription Tier</span>
                <select
                  value={editingPlanUser.plan?.tier || 'free'}
                  onChange={(e) =>
                    setEditingPlanUser({
                      ...editingPlanUser,
                      plan: {
                        ...editingPlanUser.plan,
                        tier: e.target.value as 'free' | 'pro' | 'enterprise',
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent"
                >
                  <option value="free">Free (BYOK)</option>
                  <option value="pro">Pro</option>
                  <option value="enterprise">Enterprise</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-zinc-500">Monthly Token Quota (optional)</span>
                <input
                  type="number"
                  value={editingPlanUser.plan?.tokenQuotaMonthly ?? ''}
                  onChange={(e) =>
                    setEditingPlanUser({
                      ...editingPlanUser,
                      plan: {
                        ...editingPlanUser.plan,
                        tokenQuotaMonthly: e.target.value ? Number(e.target.value) : null,
                      },
                    })
                  }
                  placeholder="Unlimited (BYOK)"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent font-mono"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-zinc-500">Daily Request Cap (optional)</span>
                <input
                  type="number"
                  value={editingPlanUser.plan?.requestQuotaDaily ?? ''}
                  onChange={(e) =>
                    setEditingPlanUser({
                      ...editingPlanUser,
                      plan: {
                        ...editingPlanUser.plan,
                        requestQuotaDaily: e.target.value ? Number(e.target.value) : null,
                      },
                    })
                  }
                  placeholder="Default rate limit"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent font-mono"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPlanUser(null)}
                className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void updateAdminUser(editingPlanUser.id, { plan: editingPlanUser.plan }).then(() => {
                    setNotice(`Updated plan for ${editingPlanUser.email || editingPlanUser.name}.`);
                    setEditingPlanUser(null);
                    void loadTab('users');
                  });
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 cursor-pointer"
              >
                Save Plan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
