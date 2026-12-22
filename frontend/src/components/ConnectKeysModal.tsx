import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  KeyRound,
  Plus,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  getStoredKeys,
  maskApiKey,
  setGeminiKey,
  setOpenRouterKey,
  startOpenRouterOAuth,
  type StoredKeysState,
} from '../api/authStorage';
import {
  addUserMcpServer,
  deleteUserMcpServer,
  fetchConnectedMcpTools,
  fetchUserMcpServers,
  McpOAuthRequiredError,
  saveAccountKeys,
  startMcpOAuth,
  toggleUserMcpServer,
  type AccountKeysStatus,
  type DiscoveredMcpTool,
  type UserMcpServerSummary,
} from '../api/keysApi';

interface ConnectKeysModalProps {
  isOpen: boolean;
  onClose: () => void;
  onKeysChanged: (keys: StoredKeysState, accountKeys?: AccountKeysStatus) => void;
  accountKeys?: AccountKeysStatus | null;
  initialTab?: 'keys' | 'mcp';
}

export function ConnectKeysModal({
  isOpen,
  onClose,
  onKeysChanged,
  accountKeys,
  initialTab = 'keys',
}: ConnectKeysModalProps) {
  const [activeTab, setActiveTab] = useState<'keys' | 'mcp'>(initialTab);
  const [keys, setKeys] = useState<StoredKeysState>(() => getStoredKeys());
  const [showAdvanced, setShowAdvanced] = useState(
    Boolean(keys.geminiKey || accountKeys?.hasGeminiKey)
  );
  const [geminiDraft, setGeminiDraft] = useState('');
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // MCP state
  const [mcpServers, setMcpServers] = useState<UserMcpServerSummary[]>([]);
  const [mcpTools, setMcpTools] = useState<DiscoveredMcpTool[]>([]);
  const [mcpName, setMcpName] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpToken, setMcpToken] = useState('');
  const [mcpLoading, setMcpLoading] = useState(false);
  const [mcpError, setMcpError] = useState<string | null>(null);
  const [mcpSuccess, setMcpSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    setKeys(getStoredKeys());
    setSyncMessage(null);
    if (activeTab === 'mcp') {
      void loadMcpServers();
    }
  }, [isOpen, activeTab]);

  const loadMcpServers = async () => {
    try {
      const [list, tools] = await Promise.all([
        fetchUserMcpServers(),
        fetchConnectedMcpTools().catch(() => [] as DiscoveredMcpTool[]),
      ]);
      setMcpServers(list);
      setMcpTools(tools);
    } catch (err) {
      setMcpError(err instanceof Error ? err.message : 'Unable to load MCP servers.');
    }
  };

  if (!isOpen) return null;

  const hasOpenRouter = Boolean(keys.openrouterKey || accountKeys?.hasOpenRouterKey);
  const openRouterDisplay = keys.openrouterKey
    ? maskApiKey(keys.openrouterKey)
    : accountKeys?.openrouterKeyHint || 'Saved to account';

  const hasGemini = Boolean(keys.geminiKey || accountKeys?.hasGeminiKey);
  const geminiDisplay = keys.geminiKey
    ? maskApiKey(keys.geminiKey)
    : accountKeys?.geminiKeyHint || 'Saved to account';

  const handleConnectOpenRouter = async () => {
    setOauthError(null);
    setIsRedirecting(true);
    try {
      await startOpenRouterOAuth();
    } catch (err) {
      setIsRedirecting(false);
      setOauthError(
        err instanceof Error ? err.message : 'Unable to start OpenRouter login.'
      );
    }
  };

  const handleDisconnectOpenRouter = async () => {
    setOpenRouterKey('');
    const next = getStoredKeys();
    setKeys(next);
    try {
      const updated = await saveAccountKeys({ openrouterKey: '' });
      onKeysChanged(next, updated);
    } catch {
      onKeysChanged(next);
    }
  };

  const handleSaveGeminiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = geminiDraft.trim();
    if (!trimmed) return;
    setGeminiKey(trimmed);
    setGeminiDraft('');
    const next = getStoredKeys();
    setKeys(next);
    try {
      const updated = await saveAccountKeys({ geminiKey: trimmed });
      setSyncMessage('Encrypted & saved to your account (works across browsers).');
      onKeysChanged(next, updated);
    } catch {
      onKeysChanged(next);
    }
  };

  const handleClearGeminiKey = async () => {
    setGeminiKey('');
    setGeminiDraft('');
    const next = getStoredKeys();
    setKeys(next);
    try {
      const updated = await saveAccountKeys({ geminiKey: '' });
      onKeysChanged(next, updated);
    } catch {
      onKeysChanged(next);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {
        type?: string;
        ok?: boolean;
        message?: string;
        serverName?: string;
        toolCount?: number;
      } | null;
      if (!data || data.type !== 'pithra-mcp-oauth-complete') return;

      setMcpLoading(false);
      if (data.ok) {
        setMcpName('');
        setMcpUrl('');
        setMcpToken('');
        setMcpError(null);
        setMcpSuccess(
          data.message ||
            `Connected "${data.serverName ?? 'MCP server'}" (${data.toolCount ?? 0} tools discovered).`
        );
        void loadMcpServers();
      } else {
        setMcpError(data.message || 'MCP OAuth authorization failed.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isOpen]);

  const handleAddMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    setMcpError(null);
    setMcpSuccess(null);
    setMcpLoading(true);
    try {
      const res = await addUserMcpServer({
        name: mcpName,
        url: mcpUrl,
        authToken: mcpToken || undefined,
      });
      setMcpServers((prev) => [...prev, res.server]);
      setMcpTools((prev) => [
        ...prev,
        ...res.discoveredTools.map((t) => ({
          server: res.server.name,
          name: t.name,
          description: t.description,
        })),
      ]);
      setMcpName('');
      setMcpUrl('');
      setMcpToken('');
      setMcpSuccess(
        `Connected "${res.server.name}" (${res.discoveredTools.length} tool${
          res.discoveredTools.length === 1 ? '' : 's'
        } discovered).`
      );
      setMcpLoading(false);
    } catch (err) {
      if (err instanceof McpOAuthRequiredError) {
        try {
          const authUrl = await startMcpOAuth({ name: mcpName, url: mcpUrl });
          const popup = window.open(
            authUrl,
            'pithra-mcp-oauth',
            'width=540,height=680,menubar=no,toolbar=no'
          );
          if (!popup) {
            setMcpError('Popup blocked. Please allow popups and try again.');
            setMcpLoading(false);
          }
          return;
        } catch (oauthErr) {
          setMcpError(
            oauthErr instanceof Error ? oauthErr.message : 'Failed to start MCP OAuth.'
          );
        }
      } else {
        setMcpError(err instanceof Error ? err.message : 'Failed to connect MCP server.');
      }
      setMcpLoading(false);
    }
  };

  const handleToggleMcp = async (server: UserMcpServerSummary) => {
    const nextEnabled = !server.enabled;
    setMcpServers((prev) =>
      prev.map((s) => (s.id === server.id ? { ...s, enabled: nextEnabled } : s))
    );
    try {
      await toggleUserMcpServer(server.id, nextEnabled);
    } catch {
      setMcpServers((prev) =>
        prev.map((s) => (s.id === server.id ? { ...s, enabled: server.enabled } : s))
      );
    }
  };

  const handleDeleteMcp = async (id: string) => {
    setMcpServers((prev) => prev.filter((s) => s.id !== id));
    try {
      await deleteUserMcpServer(id);
    } catch {
      void loadMcpServers();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {activeTab === 'keys' ? (
              <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Wrench className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            )}
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Connections &amp; Tools
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="shrink-0 px-4 sm:px-5 pt-3 border-b border-zinc-200 dark:border-zinc-800 flex gap-4 text-xs font-medium">
          <button
            type="button"
            onClick={() => setActiveTab('keys')}
            className={`pb-2.5 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'keys'
                ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            AI Model Keys
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mcp')}
            className={`pb-2.5 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'mcp'
                ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            MCP Tools
          </button>
        </div>

        {activeTab === 'keys' ? (
          <div className="p-4 sm:p-5 space-y-5 overflow-y-auto">
            {/* Primary CTA: OpenRouter OAuth PKCE */}
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/5 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    OpenRouter (Recommended)
                  </h3>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                    One-click OAuth for Claude, GPT-4o, Gemini, and DeepSeek with optional spending limits.
                  </p>
                </div>
                {hasOpenRouter && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 shrink-0">
                    <CheckCircle2 className="w-3 h-3" />
                    Connected
                  </span>
                )}
              </div>

              {hasOpenRouter ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <code className="min-w-0 truncate text-xs font-mono text-zinc-600 dark:text-zinc-300 bg-white dark:bg-zinc-900 px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-800">
                    {openRouterDisplay}
                  </code>
                  <button
                    type="button"
                    onClick={handleDisconnectOpenRouter}
                    className="inline-flex items-center gap-1.5 text-xs text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 px-2.5 py-1 rounded hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Disconnect
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleConnectOpenRouter}
                  disabled={isRedirecting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <span>
                    {isRedirecting ? 'Redirecting to OpenRouter...' : 'Connect with OpenRouter'}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}

              {oauthError && (
                <p className="text-xs text-red-600 dark:text-red-400">{oauthError}</p>
              )}
            </div>

            {/* Secondary Option: Direct Gemini Key */}
            <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-900/60 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors"
              >
                <span className="flex items-center gap-1.5">
                  {showAdvanced ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  Advanced: Use Direct Gemini API Key
                </span>
                {hasGemini && (
                  <span className="text-emerald-600 dark:text-emerald-400">Saved</span>
                )}
              </button>

              {showAdvanced && (
                <div className="p-4 space-y-3 border-t border-zinc-200 dark:border-zinc-800">
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Use your Google AI Studio key directly. Encrypted with AES-256-GCM in your account so it works across any browser or device.
                  </p>

                  {hasGemini ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <code className="min-w-0 truncate text-xs font-mono text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-900 px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-800">
                        {geminiDisplay}
                      </code>
                      <button
                        type="button"
                        onClick={handleClearGeminiKey}
                        className="inline-flex items-center gap-1.5 text-xs text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 px-2.5 py-1 rounded hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleSaveGeminiKey} className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="password"
                        value={geminiDraft}
                        onChange={(e) => setGeminiDraft(e.target.value)}
                        placeholder="AIza..."
                        autoComplete="off"
                        className="flex-1 min-w-0 text-xs font-mono px-3 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="submit"
                        disabled={!geminiDraft.trim()}
                        className="px-3 py-1.5 rounded-md text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 disabled:opacity-40 transition-colors"
                      >
                        Save
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>

            {syncMessage && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">{syncMessage}</p>
            )}

            <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Keys are encrypted at rest (AES-256-GCM) in your account and never sent back in plaintext.
              </span>
            </div>
          </div>
        ) : (
          <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Connect remote HTTP MCP servers (e.g., Notion, Linear, GitHub, custom APIs). Pithra automatically discovers their tools and lets your AI models call them.
            </p>

            <form onSubmit={handleAddMcp} className="space-y-2.5 p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={mcpName}
                  onChange={(e) => setMcpName(e.target.value)}
                  placeholder="Name (e.g. notion)"
                  required
                  className="text-xs px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-emerald-500"
                />
                <input
                  type="password"
                  value={mcpToken}
                  onChange={(e) => setMcpToken(e.target.value)}
                  placeholder="Bearer token (optional)"
                  autoComplete="off"
                  className="text-xs px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={mcpUrl}
                  onChange={(e) => setMcpUrl(e.target.value)}
                  placeholder="https://your-mcp-server.example.com/mcp"
                  required
                  className="flex-1 min-w-0 text-xs font-mono px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={mcpLoading || !mcpName.trim() || !mcpUrl.trim()}
                  className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {mcpLoading ? 'Testing...' : 'Connect'}
                </button>
              </div>
              {mcpError && <p className="text-xs text-red-600 dark:text-red-400">{mcpError}</p>}
              {mcpSuccess && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400">{mcpSuccess}</p>
              )}
            </form>

            <div className="space-y-2">
              {mcpServers.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center py-4">
                  No custom MCP servers connected yet.
                </p>
              ) : (
                mcpServers.map((s) => {
                  const serverTools = mcpTools.filter((t) => t.server === s.name);
                  return (
                    <div
                      key={s.id}
                      className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                              {s.name}
                            </span>
                            {s.authTokenHint && (
                              <span className="text-[10px] font-mono text-zinc-500">
                                {s.authTokenHint}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-mono text-zinc-500 truncate">{s.url}</p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleMcp(s)}
                            className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                              s.enabled
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                                : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                            }`}
                          >
                            {s.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteMcp(s.id)}
                            className="p-1 rounded text-zinc-400 hover:text-red-500 transition-colors cursor-pointer"
                            aria-label={`Remove ${s.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {serverTools.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1 border-t border-zinc-100 dark:border-zinc-800/80">
                          {serverTools.slice(0, 12).map((t) => (
                            <span
                              key={`${t.server}.${t.name}`}
                              title={t.description || t.name}
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                            >
                              {t.name}
                            </span>
                          ))}
                          {serverTools.length > 12 && (
                            <span className="text-[10px] text-zinc-500 px-1">
                              +{serverTools.length - 12} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
