import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { StatusBar } from './components/StatusBar';
import { ChatThread } from './components/ChatThread';
import { Composer } from './components/Composer';
import { LoadingScreen } from './components/LoadingScreen';

const ConnectKeysModal = lazy(() =>
  import('./components/ConnectKeysModal').then((m) => ({ default: m.ConnectKeysModal }))
);
const ArtifactViewerModal = lazy(() =>
  import('./components/ArtifactViewerModal').then((m) => ({ default: m.ArtifactViewerModal }))
);
const WorkingMemoryModal = lazy(() =>
  import('./components/WorkingMemoryModal').then((m) => ({ default: m.WorkingMemoryModal }))
);

const AuthPage = lazy(() =>
  import('./components/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const LandingPage = lazy(() =>
  import('./components/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const TermsPage = lazy(() =>
  import('./components/TermsPage').then((m) => ({ default: m.TermsPage }))
);
import { useTheme } from './hooks/useTheme';
import { useLocalFolder } from './hooks/useLocalFolder';
import { streamMessage } from './api/sseClient';
import {
  getApiKeyForProvider,
  getStoredKeys,
  handleOpenRouterCallbackIfPresent,
  type StoredKeysState,
} from './api/authStorage';
import {
  fetchAccountKeysStatus,
  fetchAvailableModels,
  saveAccountKeys,
  type AccountKeysStatus,
  type DiscoveredModelOption,
} from './api/keysApi';
import {
  fetchHealthStatus,
  getCurrentUser,
  loginWithEmail,
  loginWithOpenRouterKey,
  logout,
  resendVerification,
  signupWithEmail,
  startGitHubOAuth,
  startGoogleOAuth,
  verifyEmail,
  type AuthUserProfile,
} from './api/authApi';
import {
  compactSession,
  createSession,
  deleteSession,
  fetchArtifact,
  getSession,
  listSessions,
  rewindSession,
  toSessionSummary,
  updateSession,
  type ArtifactDetail,
} from './api/sessionsApi';
import type {
  ArtifactRef,
  BackendTurn,
  ChatMessage,
  Checkpoint,
  ProviderModel,
  SessionMetrics,
  SessionSummary,
  TelemetryState,
  WorkingMemory,
} from './types/pithra';
import { splitProviderModel, toProviderModel } from './types/pithra';

const DEFAULT_PROVIDER =
  import.meta.env.VITE_DEFAULT_PROVIDER === 'openrouter' ? 'openrouter' : 'gemini';
const DEFAULT_MODEL_ID = import.meta.env.VITE_DEFAULT_MODEL?.trim();
if (!DEFAULT_MODEL_ID) {
  throw new Error('Missing required environment variable: VITE_DEFAULT_MODEL');
}
const DEFAULT_MODEL: ProviderModel = toProviderModel(DEFAULT_PROVIDER, DEFAULT_MODEL_ID);

const INITIAL_TELEMETRY: TelemetryState = {
  promptTokens: 0,
  completionTokens: 0,
  cachedTokens: 0,
  tokensSaved: 0,
  cacheHit: false,
  cumulativeSavedPct: 0,
};

function metricsToTelemetry(metrics?: SessionMetrics): TelemetryState {
  if (!metrics) return INITIAL_TELEMETRY;
  const raw = metrics.rawConversationTokens ?? 0;
  const actual = metrics.actualSentTokens ?? 0;
  const cached = metrics.cachedInputTokens ?? 0;
  const tokensSaved = Math.max(0, raw - actual);
  const cumulativeSavedPct =
    raw > 0 ? Number(Math.min(100, (tokensSaved / raw) * 100).toFixed(1)) : 0;

  return {
    promptTokens: actual,
    completionTokens: 0,
    cachedTokens: cached,
    tokensSaved,
    cacheHit: cached > 0,
    cumulativeSavedPct,
  };
}

function turnsToMessages(turns: BackendTurn[]): ChatMessage[] {
  return turns
    .filter((t): t is BackendTurn & { role: 'user' | 'assistant' } =>
      t.role === 'user' || t.role === 'assistant'
    )
    .map((t) => ({
      id: t._id,
      turnIndex: t.turnIndex,
      role: t.role,
      content: t.content,
      modelUsed: t.provider && t.model ? toProviderModel(t.provider, t.model) : t.model,
      artifacts: t.artifactIds?.map((id) => ({
        id,
        label: `Artifact #${id.slice(-6)}`,
      })),
      createdAt: t.createdAt,
    }));
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function pickPreferredOpenRouterModel(
  models: DiscoveredModelOption[]
): ProviderModel | null {
  const openrouterModels = models.filter((m) => m.provider === 'openrouter');
  if (openrouterModels.length === 0) return null;
  const freeModel = openrouterModels.find((m) => m.isFree);
  if (freeModel) return freeModel.id;
  const preferredIds = [
    'openrouter:google/gemini-2.5-flash',
    'openrouter:anthropic/claude-3.7-sonnet',
    'openrouter:openai/gpt-4o-mini',
  ];
  for (const id of preferredIds) {
    if (openrouterModels.some((m) => m.id === id)) {
      return id as ProviderModel;
    }
  }
  return openrouterModels[0].id;
}

/**
 * Loads the user's saved account key status from the server and automatically
 * migrates any keys present only in browser localStorage into MongoDB.
 */
async function fetchAndMigrateAccountKeys(): Promise<AccountKeysStatus> {
  const status = await fetchAccountKeysStatus();
  const stored = getStoredKeys();
  const payload: { geminiKey?: string; openrouterKey?: string } = {};

  if (stored.geminiKey.trim() && !status.hasGeminiKey) {
    payload.geminiKey = stored.geminiKey.trim();
  }
  if (stored.openrouterKey.trim() && !status.hasOpenRouterKey) {
    payload.openrouterKey = stored.openrouterKey.trim();
  }

  if (Object.keys(payload).length > 0) {
    return saveAccountKeys(payload);
  }
  return status;
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const {
    folderName,
    filePaths,
    mode: workspaceMode,
    isScanning: isScanningFolder,
    error: folderError,
    fallbackInputRef,
    singleFileInputRef,
    workspaceContext,
    openFolder,
    handleFallbackFiles,
    openSingleFile,
    handleSingleFiles,
    importFromGitHubUrl,
    readFile,
    applyFileEdit,
    connectBridge,
    clearFolder,
  } = useLocalFolder();
  const [attachedFiles, setAttachedFiles] = useState<string[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState(false);
  const [model, setModel] = useState<ProviderModel>(DEFAULT_MODEL);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetryState>(INITIAL_TELEMETRY);
  const [apiError, setApiError] = useState<string | null>(null);
  const [keysState, setKeysState] = useState<StoredKeysState>(() => getStoredKeys());
  const [accountKeys, setAccountKeys] = useState<AccountKeysStatus | null>(null);
  const [dynamicModels, setDynamicModels] = useState<DiscoveredModelOption[]>([]);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);
  const [connectModalTab, setConnectModalTab] = useState<'keys' | 'mcp'>('keys');
  const [currentUser, setCurrentUser] = useState<AuthUserProfile | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [verificationBannerDismissed, setVerificationBannerDismissed] = useState(false);
  const [isResendingVerification, setIsResendingVerification] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [showAuthPage, setShowAuthPage] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [activeWorkingMemory, setActiveWorkingMemory] = useState<WorkingMemory>({
    goal: '',
    decisions: [],
    constraints: [],
    activeEntities: [],
  });
  const [activeCheckpoint, setActiveCheckpoint] = useState<Checkpoint | null>(null);
  const [isMemoryModalOpen, setIsMemoryModalOpen] = useState(false);
  const [artifactModalOpen, setArtifactModalOpen] = useState(false);
  const [artifactLoading, setArtifactLoading] = useState(false);
  const [artifactDetail, setArtifactDetail] = useState<ArtifactDetail | null>(null);
  const [artifactError, setArtifactError] = useState<string | null>(null);
  const [isAdminView, setIsAdminView] = useState(() => window.location.pathname === '/admin');
  const [isTermsView, setIsTermsView] = useState(() => window.location.pathname === '/terms');
  const [maintenanceBanner, setMaintenanceBanner] = useState<string | null>(null);

  useEffect(() => {
    const onPopState = () => {
      setIsAdminView(window.location.pathname === '/admin');
      setIsTermsView(window.location.pathname === '/terms');
    };
    window.addEventListener('popstate', onPopState);
    void fetchHealthStatus()
      .then((h) => {
        if (h.maintenanceMode && h.maintenanceBanner) {
          setMaintenanceBanner(h.maintenanceBanner);
        }
      })
      .catch(() => undefined);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToAdmin = useCallback((open: boolean) => {
    setIsAdminView(open);
    setIsTermsView(false);
    const targetPath = open ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  const navigateToTerms = useCallback((open: boolean) => {
    setIsTermsView(open);
    if (open) {
      setIsAdminView(false);
    }
    const targetPath = open ? '/terms' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    if (open) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const streamAbortRef = useRef<AbortController | null>(null);
  const loadAbortRef = useRef<AbortController | null>(null);
  const loadSeqRef = useRef(0);
  const hasAutoPromptedKeysRef = useRef(false);

  const maybePromptForKeys = useCallback((status?: AccountKeysStatus | null) => {
    if (hasAutoPromptedKeysRef.current) return;
    const local = getStoredKeys();
    const hasAnyKey = Boolean(
      local.openrouterKey.trim() ||
        local.geminiKey.trim() ||
        status?.hasOpenRouterKey ||
        status?.hasGeminiKey
    );
    if (!hasAnyKey) {
      hasAutoPromptedKeysRef.current = true;
      setConnectModalTab('keys');
      setIsConnectModalOpen(true);
    }
  }, []);

  const loadSessionById = useCallback(async (id: string) => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    const seq = ++loadSeqRef.current;
    setIsLoadingSession(true);

    try {
      const { session, turns } = await getSession(id, controller.signal);
      if (seq !== loadSeqRef.current) return;

      const sessionModel = toProviderModel(session.activeProvider, session.activeModel);
      setModel(sessionModel);
      setMessages(turnsToMessages(turns));
      setTelemetry(metricsToTelemetry(session.metrics));
      setActiveWorkingMemory(
        session.workingMemory ?? { goal: '', decisions: [], constraints: [], activeEntities: [] }
      );
      setActiveCheckpoint(session.latestCheckpoint ?? null);
      setSessions((prev) =>
        prev.map((s) => (s.id === session._id ? toSessionSummary(session) : s))
      );
      setApiError(null);
    } catch (err) {
      if (isAbortError(err) || seq !== loadSeqRef.current) return;
      setApiError(err instanceof Error ? err.message : 'Failed to load session.');
    } finally {
      if (seq === loadSeqRef.current) {
        setIsLoadingSession(false);
      }
    }
  }, []);

  const loadUserSessions = useCallback(async (signal?: AbortSignal) => {
    try {
      const list = await listSessions(signal);
      const summaries = list.map(toSessionSummary);
      setSessions(summaries);
      setApiError(null);

      if (summaries.length > 0) {
        const first = summaries[0];
        setActiveSessionId(first.id);
        setModel(first.activeModel);
        await loadSessionById(first.id);
      } else {
        setActiveSessionId(null);
        setMessages([]);
        setTelemetry(INITIAL_TELEMETRY);
      }
    } catch (err) {
      if (isAbortError(err)) return;
      setApiError(err instanceof Error ? err.message : 'Unable to reach Pithra backend.');
    }
  }, [loadSessionById]);

  useEffect(() => {
    const controller = new AbortController();

    (async () => {
      // Check for `?auth_error=...`, `?verify_token=...`, or `?reset_token=...`
      const url = new URL(window.location.href);
      const redirectError = url.searchParams.get('auth_error');
      const verifyTokenParam = url.searchParams.get('verify_token');
      const resetTokenParam = url.searchParams.get('reset_token');

      if (redirectError) {
        setAuthError(redirectError);
        url.searchParams.delete('auth_error');
      }
      if (resetTokenParam) {
        setResetToken(resetTokenParam);
        setShowAuthPage(true);
        url.searchParams.delete('reset_token');
      }
      if (verifyTokenParam) {
        url.searchParams.delete('verify_token');
      }
      if (redirectError || verifyTokenParam || resetTokenParam) {
        window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
      }

      if (verifyTokenParam) {
        try {
          const verifiedUser = await verifyEmail(verifyTokenParam);
          setCurrentUser(verifiedUser);
          setVerificationMessage('Your email has been verified. Welcome to Pithra!');
          setAuthNotice('Your email has been verified.');
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Email verification failed.';
          setAuthError(msg);
          setVerificationMessage(msg);
        }
      }

      // 1. Handle OpenRouter OAuth PKCE callback if returning from OpenRouter
      const oauthResult = await handleOpenRouterCallbackIfPresent();
      if (oauthResult.handled) {
        if (oauthResult.connected) {
          const updatedKeys = getStoredKeys();
          setKeysState(updatedKeys);
          if (updatedKeys.openrouterKey) {
            try {
              const user = await loginWithOpenRouterKey(updatedKeys.openrouterKey);
              setCurrentUser(user);
              setIsCheckingAuth(false);
              void saveAccountKeys({ openrouterKey: updatedKeys.openrouterKey })
                .then(setAccountKeys)
                .catch(() => undefined);
              void fetchAvailableModels(updatedKeys)
                .then((models) => {
                  setDynamicModels(models);
                  const preferred = pickPreferredOpenRouterModel(models);
                  if (preferred) {
                    setModel((curr) =>
                      splitProviderModel(curr).provider === 'gemini' &&
                      !updatedKeys.geminiKey.trim()
                        ? preferred
                        : curr
                    );
                  }
                })
                .catch(() => undefined);
              await loadUserSessions(controller.signal);
              return;
            } catch (err) {
              setAuthError(
                err instanceof Error ? err.message : 'OpenRouter sign-in failed.'
              );
            }
          }
        } else if (oauthResult.error) {
          setAuthError(oauthResult.error);
        }
      }

      // 2. Otherwise check existing HttpOnly session cookie
      try {
        const user = await getCurrentUser(controller.signal);
        setCurrentUser(user);
        setIsCheckingAuth(false);
        if (user) {
          void fetchAndMigrateAccountKeys()
            .then((status) => {
              setAccountKeys(status);
              maybePromptForKeys(status);
            })
            .catch(() => maybePromptForKeys(null));
          void fetchAvailableModels(getStoredKeys())
            .then(setDynamicModels)
            .catch(() => undefined);
          await loadUserSessions(controller.signal);
        }
      } catch (err) {
        if (isAbortError(err)) return;
        setIsCheckingAuth(false);
        setAuthError(err instanceof Error ? err.message : 'Unable to verify session.');
      }
    })();

    return () => {
      controller.abort();
      streamAbortRef.current?.abort();
      loadAbortRef.current?.abort();
    };
  }, [loadUserSessions, maybePromptForKeys]);

  const handleNewSession = async () => {
    streamAbortRef.current?.abort();
    loadAbortRef.current?.abort();
    loadSeqRef.current++;
    setIsStreaming(false);

    try {
      const { provider, model: modelId } = splitProviderModel(model);
      const created = await createSession({ provider, model: modelId });
      const summary = toSessionSummary(created);

      setSessions((prev) => [summary, ...prev]);
      setActiveSessionId(summary.id);
      setMessages([]);
      setTelemetry(INITIAL_TELEMETRY);
      setApiError(null);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to create session.');
    }
  };

  const handleSelectSession = (id: string) => {
    if (id === activeSessionId) return;
    streamAbortRef.current?.abort();
    setIsStreaming(false);
    setActiveSessionId(id);
    setMessages([]);
    setTelemetry(INITIAL_TELEMETRY);

    const selected = sessions.find((s) => s.id === id);
    if (selected) {
      setModel(selected.activeModel);
    }

    void loadSessionById(id);
  };

  const handleDeleteSession = async (id: string) => {
    if (id === activeSessionId) {
      streamAbortRef.current?.abort();
      loadAbortRef.current?.abort();
      setIsStreaming(false);
    }

    try {
      await deleteSession(id);
      setApiError(null);

      const remaining = sessions.filter((s) => s.id !== id);
      setSessions(remaining);

      if (id === activeSessionId) {
        if (remaining.length > 0) {
          const next = remaining[0];
          setActiveSessionId(next.id);
          setModel(next.activeModel);
          setMessages([]);
          setTelemetry(INITIAL_TELEMETRY);
          await loadSessionById(next.id);
        } else {
          setActiveSessionId(null);
          setMessages([]);
          setTelemetry(INITIAL_TELEMETRY);
        }
      }
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to delete session.');
    }
  };

  const handleModelChange = (nextModel: ProviderModel) => {
    setModel(nextModel);

    if (!activeSessionId) return;

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSessionId ? { ...s, activeModel: nextModel } : s
      )
    );

    const { provider, model: modelId } = splitProviderModel(nextModel);
    void updateSession(activeSessionId, {
      activeProvider: provider,
      activeModel: modelId,
    }).catch((err) => {
      setApiError(err instanceof Error ? err.message : 'Failed to update model.');
    });
  };

  const handleRegenerate = () => {
    if (isStreaming) return;
    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUserMsg?.content.trim()) return;
    void handleSend(lastUserMsg.content);
  };

  const handleEditMessage = async (messageId: string, newContent: string) => {
    if (isStreaming) return;
    const idx = messages.findIndex((m) => m.id === messageId);
    if (idx === -1) return;

    const targetMsg = messages[idx];
    const fromTurnIndex = targetMsg.turnIndex ?? idx + 1;

    if (activeSessionId) {
      try {
        await rewindSession(activeSessionId, fromTurnIndex);
      } catch (err) {
        setApiError(err instanceof Error ? err.message : 'Failed to rewind thread.');
        return;
      }
    }

    setMessages((prev) => prev.slice(0, idx));
    await handleSend(newContent);
  };

  const handleOpenArtifact = async (artifact: ArtifactRef) => {
    setArtifactModalOpen(true);
    setArtifactLoading(true);
    setArtifactDetail(null);
    setArtifactError(null);
    try {
      const detail = await fetchArtifact(artifact.id);
      setArtifactDetail(detail);
    } catch (err) {
      setArtifactError(err instanceof Error ? err.message : 'Failed to load artifact.');
    } finally {
      setArtifactLoading(false);
    }
  };

  const handleToggleAttachFile = (path: string) => {
    setAttachedFiles((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const handleClearFolder = () => {
    clearFolder();
    setAttachedFiles([]);
  };

  const handleApplyFileEdit = async (messageId: string, editId: string) => {
    const targetMsg = messages.find((m) => m.id === messageId);
    const targetEdit = targetMsg?.fileEdits?.find((e) => e.id === editId);
    if (!targetEdit) return;

    const result = await applyFileEdit(targetEdit);
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId || !m.fileEdits) return m;
        return {
          ...m,
          fileEdits: m.fileEdits.map((e) =>
            e.id === editId
              ? {
                  ...e,
                  status: result.ok ? 'applied' : 'error',
                  error: result.error,
                }
              : e
          ),
        };
      })
    );
  };

  const handleRejectFileEdit = (messageId: string, editId: string) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId || !m.fileEdits) return m;
        return {
          ...m,
          fileEdits: m.fileEdits.map((e) =>
            e.id === editId ? { ...e, status: 'rejected', error: undefined } : e
          ),
        };
      })
    );
  };

  const handleApplyAllFileEdits = async (messageId: string) => {
    const targetMsg = messages.find((m) => m.id === messageId);
    const pendingEdits =
      targetMsg?.fileEdits?.filter((e) => e.status === 'pending' || e.status === 'error') ?? [];
    for (const edit of pendingEdits) {
      await handleApplyFileEdit(messageId, edit.id);
    }
  };

  const handleRenameSession = (id: string, title: string) => {
    setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title } : s)));
    void updateSession(id, { title }).catch((err) => {
      setApiError(err instanceof Error ? err.message : 'Failed to rename thread.');
    });
  };

  const handleSend = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    const filesToAttach = overrideText ? [] : [...attachedFiles];
    if ((!trimmed && filesToAttach.length === 0) || isStreaming) return;

    const { provider } = splitProviderModel(model);
    const hasProviderKey =
      Boolean(getApiKeyForProvider(provider)) ||
      (provider === 'openrouter'
        ? Boolean(accountKeys?.hasOpenRouterKey)
        : Boolean(accountKeys?.hasGeminiKey));
    if (!hasProviderKey) {
      setApiError(
        `Connect your ${provider === 'openrouter' ? 'OpenRouter' : 'Gemini'} API key to start chatting.`
      );
      setIsConnectModalOpen(true);
      return;
    }

    setApiError(null);

    let sessionId = activeSessionId;
    if (!sessionId) {
      try {
        const { provider, model: modelId } = splitProviderModel(model);
        const created = await createSession({ provider, model: modelId });
        const summary = toSessionSummary(created);
        sessionId = summary.id;
        setSessions((prev) => [summary, ...prev]);
        setActiveSessionId(sessionId);
      } catch (err) {
        setApiError(err instanceof Error ? err.message : 'Failed to create session.');
        return;
      }
    }

    // Read any explicitly attached local files on the client before sending
    let outgoingPrompt = trimmed;
    let attachedNote: string | undefined;
    if (filesToAttach.length > 0) {
      const blocks: string[] = [];
      for (const filePath of filesToAttach) {
        const content = await readFile(filePath);
        if (content !== null) {
          blocks.push(`--- File: ${filePath} ---\n\`\`\`\n${content}\n\`\`\``);
        }
      }
      if (blocks.length > 0) {
        outgoingPrompt = trimmed
          ? `${trimmed}\n\n${blocks.join('\n\n')}`
          : blocks.join('\n\n');
        attachedNote = `Attached ${blocks.length} local file${blocks.length > 1 ? 's' : ''}: ${filesToAttach.join(', ')}`;
      }
    }

    const displayContent =
      trimmed || `Attached: ${filesToAttach.join(', ')}`;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: displayContent,
      statusNote: attachedNote,
      createdAt: new Date().toISOString(),
    };

    const assistantId = crypto.randomUUID();
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      modelUsed: model,
      createdAt: new Date().toISOString(),
    };

    // Match backend auto-title behavior for the first user message
    const targetSessionId = sessionId;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === targetSessionId && s.title === 'New Pithra Session'
          ? {
              ...s,
              title: displayContent.slice(0, 50),
              activeModel: model,
              updatedAt: new Date().toISOString(),
            }
          : s
      )
    );

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput('');
    setAttachedFiles([]);
    setIsStreaming(true);

    const controller = new AbortController();
    streamAbortRef.current = controller;

    const runStreamRound = async (promptText: string, round: number): Promise<void> => {
      let pendingFileRequest: string[] | null = null;

      await streamMessage(
        targetSessionId,
        promptText,
        model,
        {
          onChunk: (text) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: m.content + text } : m
              )
            );
          },
          onStatus: (step, detail) => {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id === userMsg.id) {
                  return {
                    ...m,
                    statusNote: m.statusNote ? `${m.statusNote} • ${detail}` : detail,
                  };
                }
                if (m.id === assistantId && step === 'harness_tool') {
                  return {
                    ...m,
                    content: '',
                    statusNote: m.statusNote ? `${m.statusNote} • ${detail}` : detail,
                  };
                }
                return m;
              })
            );
          },
          onFileRequest: (paths) => {
            pendingFileRequest = paths;
          },
          onFileEditProposals: (edits) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      fileEdits: edits.map((e) => ({ ...e, status: 'pending' as const })),
                    }
                  : m
              )
            );
          },
          onTelemetry: (t) => setTelemetry(t),
          onDone: (turnIndex) => {
            if (typeof turnIndex === 'number') {
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id === assistantId) return { ...m, turnIndex };
                  if (m.id === userMsg.id) return { ...m, turnIndex: turnIndex - 1 };
                  return m;
                })
              );
            }
            if (!pendingFileRequest || round >= 3) {
              setIsStreaming(false);
            }
          },
          onError: (err) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content ? `${m.content}\n\nError: ${err}` : `Error: ${err}` }
                  : m
              )
            );
            if (err.toLowerCase().includes('api key')) {
              setIsConnectModalOpen(true);
            }
            setIsStreaming(false);
          },
        },
        controller.signal,
        workspaceContext
      );

      if (pendingFileRequest && round < 3 && !controller.signal.aborted) {
        const requestedPaths: string[] = pendingFileRequest;
        const fileBlocks: string[] = [];
        const readPaths: string[] = [];

        for (const p of requestedPaths) {
          const content = await readFile(p);
          if (content !== null) {
            fileBlocks.push(`--- File: ${p} ---\n\`\`\`\n${content}\n\`\`\``);
            readPaths.push(p);
          } else {
            fileBlocks.push(`--- File: ${p} ---\n[File not found in local workspace]`);
          }
        }

        // Clear the raw [[READ_FILE: ...]] directive before streaming the real answer
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: '',
                  statusNote:
                    readPaths.length > 0
                      ? `Read ${readPaths.length} local file${readPaths.length > 1 ? 's' : ''}: ${readPaths.join(', ')}`
                      : `Requested files not found: ${requestedPaths.join(', ')}`,
                }
              : m
          )
        );

        const followUpPrompt = `Here are the requested files from "${folderName}":\n\n${fileBlocks.join('\n\n')}`;
        await runStreamRound(followUpPrompt, round + 1);
      }
    };

    try {
      await runStreamRound(outgoingPrompt, 0);
    } catch (err) {
      if (!isAbortError(err)) {
        const message = err instanceof Error ? err.message : 'Unexpected stream error.';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: m.content ? `${m.content}\n\nError: ${message}` : `Error: ${message}` }
              : m
          )
        );
      }
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
        setIsStreaming(false);
      }
    }
  };

  const handleStop = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setIsStreaming(false);
  };

  const handleEmailAuth = async (payload: {
    mode: 'signin' | 'signup';
    name?: string;
    email: string;
    password: string;
  }) => {
    const user =
      payload.mode === 'signup'
        ? await signupWithEmail({
            name: payload.name,
            email: payload.email,
            password: payload.password,
          })
        : await loginWithEmail({
            email: payload.email,
            password: payload.password,
          });
    setCurrentUser(user);
    setAuthError(null);
    void fetchAndMigrateAccountKeys()
      .then((status) => {
        setAccountKeys(status);
        maybePromptForKeys(status);
      })
      .catch(() => maybePromptForKeys(null));
    void fetchAvailableModels(getStoredKeys())
      .then(setDynamicModels)
      .catch(() => undefined);
    await loadUserSessions();
  };

  const handleLoadDemoThread = () => {
    const now = new Date().toISOString();
    setActiveSessionId(null);
    setMessages([
      {
        id: 'demo-1',
        turnIndex: 1,
        role: 'user',
        content: 'Analyze our auth middleware and suggest how to keep mid-thread model switches cache-safe.',
        createdAt: now,
      },
      {
        id: 'demo-2',
        turnIndex: 2,
        role: 'assistant',
        modelUsed: 'gemini:gemini-2.5-flash',
        content:
          'Mapped your session pipeline into a canonical prompt prefix (`SystemRules + Checkpoint + WorkingMemory`). Switching models mid-thread preserves all pinned decisions without re-sending older turns.',
        createdAt: now,
      },
      {
        id: 'demo-3',
        turnIndex: 3,
        role: 'user',
        content: 'Switched to Claude mid-thread — now verify edge cases in token counting.',
        createdAt: now,
      },
      {
        id: 'demo-4',
        turnIndex: 4,
        role: 'assistant',
        modelUsed: 'openrouter:anthropic/claude-3.7-sonnet',
        content:
          'Picked up seamlessly from Gemini with **0ms handover** and **68% fewer tokens sent**. All working-memory constraints remain intact.\n\n*Demo preview — connect OpenRouter in 1 click for `:free` models to run live threads.*',
        createdAt: now,
      },
    ]);
    setTelemetry({
      promptTokens: 13490,
      completionTokens: 412,
      cachedTokens: 9800,
      tokensSaved: 28660,
      cacheHit: true,
      cumulativeSavedPct: 68.0,
    });
  };

  const handleLogout = async () => {
    streamAbortRef.current?.abort();
    loadAbortRef.current?.abort();
    setIsStreaming(false);
    await logout();
    setCurrentUser(null);
    setSessions([]);
    setActiveSessionId(null);
    setMessages([]);
    setTelemetry(INITIAL_TELEMETRY);
  };

  if (isTermsView) {
    return (
      <Suspense fallback={<LoadingScreen message="Loading Terms & Conditions..." />}>
        <TermsPage
          theme={theme}
          onToggleTheme={toggleTheme}
          onBack={() => navigateToTerms(false)}
        />
      </Suspense>
    );
  }

  if (isCheckingAuth) {
    return (
      <LoadingScreen
        message="Loading Pithra..."
        subtitle="Checking your session"
      />
    );
  }

  if (!currentUser) {
    if (!showAuthPage && !authError && !resetToken) {
      return (
        <Suspense fallback={<LoadingScreen message="Loading Pithra..." />}>
          <LandingPage
            theme={theme}
            onToggleTheme={toggleTheme}
            onOpenHarness={() => setShowAuthPage(true)}
            onOpenTerms={() => navigateToTerms(true)}
          />
        </Suspense>
      );
    }

    return (
      <Suspense fallback={<LoadingScreen message="Loading sign-in..." />}>
        <AuthPage
          theme={theme}
          onToggleTheme={toggleTheme}
          initialError={authError}
          initialNotice={authNotice}
          initialMode={showAuthPage ? 'signup' : 'signin'}
          resetToken={resetToken}
          onClearResetToken={() => setResetToken(null)}
          onEmailAuth={handleEmailAuth}
          onGoogleAuth={startGoogleOAuth}
          onGitHubAuth={startGitHubOAuth}
          onBackToHome={() => {
            setAuthError(null);
            setAuthNotice(null);
            setResetToken(null);
            setShowAuthPage(false);
          }}
          onOpenTerms={() => navigateToTerms(true)}
        />
      </Suspense>
    );
  }

  if (isAdminView && currentUser.role === 'admin') {
    return (
      <Suspense fallback={<LoadingScreen message="Loading Admin Console..." />}>
        <AdminDashboard
          currentUserId={currentUser.id}
          onBackToApp={() => navigateToAdmin(false)}
        />
      </Suspense>
    );
  }

  return (
    <div className="flex flex-col h-dvh bg-white text-zinc-900 dark:bg-[#1e1e1e] dark:text-zinc-100 font-sans overflow-hidden transition-colors">
      {maintenanceBanner && (
        <div className="px-4 py-1.5 bg-amber-50 border-b border-amber-200 text-amber-800 dark:bg-amber-950/60 dark:border-amber-900/60 dark:text-amber-200 text-xs text-center font-medium">
          {maintenanceBanner}
        </div>
      )}
      {((currentUser.emailVerified === false && !verificationBannerDismissed) || verificationMessage) && (
        <div className="px-4 py-1.5 bg-emerald-50 border-b border-emerald-200 text-emerald-900 dark:bg-emerald-950/50 dark:border-emerald-900/60 dark:text-emerald-200 text-xs flex items-center justify-center gap-3 flex-wrap">
          <span>
            {verificationMessage ||
              `Please verify your email (${currentUser.email}). Check your inbox for a confirmation link.`}
          </span>
          {currentUser.emailVerified === false && (
            <button
              type="button"
              disabled={isResendingVerification}
              onClick={async () => {
                setIsResendingVerification(true);
                try {
                  const res = await resendVerification();
                  setVerificationMessage(
                    res.alreadyVerified
                      ? 'Your email is already verified.'
                      : 'Verification email sent! Please check your inbox.'
                  );
                } catch (err) {
                  setVerificationMessage(
                    err instanceof Error ? err.message : 'Failed to resend verification email.'
                  );
                } finally {
                  setIsResendingVerification(false);
                }
              }}
              className="underline font-medium hover:text-emerald-700 dark:hover:text-emerald-100 disabled:opacity-50 cursor-pointer"
            >
              {isResendingVerification ? 'Sending...' : 'Resend verification email'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setVerificationBannerDismissed(true);
              setVerificationMessage(null);
            }}
            className="text-[11px] opacity-70 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      <TopBar
        telemetry={telemetry}
        sessions={sessions}
        activeTitle={sessions.find((s) => s.id === activeSessionId)?.title}
        onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
      />

      <div className="flex flex-1 min-h-0 overflow-hidden">
      <Sidebar
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={handleSelectSession}
        onNewSession={handleNewSession}
        onDeleteSession={handleDeleteSession}
        onRenameSession={handleRenameSession}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        user={currentUser}
        onLogout={handleLogout}
        theme={theme}
        onToggleTheme={toggleTheme}
        hasConnectedKey={Boolean(
          keysState.openrouterKey ||
            keysState.geminiKey ||
            accountKeys?.hasOpenRouterKey ||
            accountKeys?.hasGeminiKey
        )}
        onOpenConnectModal={() => {
          setConnectModalTab('keys');
          setIsConnectModalOpen(true);
        }}
        onOpenMcpModal={() => {
          setConnectModalTab('mcp');
          setIsConnectModalOpen(true);
        }}
        onOpenMemoryModal={activeSessionId ? () => setIsMemoryModalOpen(true) : undefined}
        onOpenAdmin={currentUser.role === 'admin' ? () => navigateToAdmin(true) : undefined}
        folderName={folderName}
        folderFiles={filePaths}
        attachedFiles={attachedFiles}
        onToggleAttachFile={handleToggleAttachFile}
        onOpenFolder={() => {
          void openFolder();
        }}
      />

      <main className="flex-1 flex flex-col min-w-0 bg-white dark:bg-[#1e1e1e]">
        {(apiError || folderError) && (
          <div className="px-5 py-2 bg-red-50 border-b border-red-200 text-xs text-red-700 dark:bg-red-950/60 dark:border-red-900/60 dark:text-red-200 flex items-center justify-between">
            <span>{apiError || folderError}</span>
            <button
              onClick={() => setApiError(null)}
              className="text-red-600 hover:text-red-900 dark:text-red-300 dark:hover:text-red-100 ml-4"
              aria-label="Dismiss error"
            >
              Dismiss
            </button>
          </div>
        )}

        {isLoadingSession ? (
          <LoadingScreen fullScreen={false} message="Loading conversation..." />
        ) : (
          <ChatThread
            messages={messages}
            isStreaming={isStreaming}
            onOpenArtifact={handleOpenArtifact}
            onApplyFileEdit={(messageId, editId) => {
              void handleApplyFileEdit(messageId, editId);
            }}
            onRejectFileEdit={handleRejectFileEdit}
            onApplyAllFileEdits={(messageId) => {
              void handleApplyAllFileEdits(messageId);
            }}
            folderName={folderName}
            folderFileCount={filePaths.length}
            onOpenFolder={() => {
              void openFolder();
            }}
            hasConnectedKey={Boolean(
              keysState.openrouterKey.trim() ||
                keysState.geminiKey.trim() ||
                accountKeys?.hasOpenRouterKey ||
                accountKeys?.hasGeminiKey
            )}
            onOpenConnectModal={() => {
              setConnectModalTab('keys');
              setIsConnectModalOpen(true);
            }}
            onLoadDemoThread={handleLoadDemoThread}
            onSendStarterPrompt={(prompt) => {
              void handleSend(prompt);
            }}
            onRegenerate={handleRegenerate}
            onEditMessage={(messageId, newContent) => {
              void handleEditMessage(messageId, newContent);
            }}
          />
        )}

        <Composer
          value={input}
          onChange={setInput}
          onSend={() => void handleSend()}
          onStop={handleStop}
          isStreaming={isStreaming}
          disabled={
            !keysState.openrouterKey.trim() &&
            !keysState.geminiKey.trim() &&
            !accountKeys?.hasOpenRouterKey &&
            !accountKeys?.hasGeminiKey
          }
          model={model}
          onModelChange={handleModelChange}
          connectedKeys={keysState}
          accountKeys={accountKeys}
          dynamicModels={dynamicModels}
          onOpenConnectModal={() => {
            setConnectModalTab('keys');
            setIsConnectModalOpen(true);
          }}
          onOpenSingleFile={openSingleFile}
          onOpenFolder={() => {
            void openFolder();
          }}
          onConnectBridge={connectBridge}
          onImportGitHubUrl={async (url) => {
            const res = await importFromGitHubUrl(url);
            if (res.kind === 'file' && res.addedPaths.length > 0) {
              setAttachedFiles((prev) => {
                const next = new Set(prev);
                for (const p of res.addedPaths) next.add(p);
                return Array.from(next);
              });
            }
            return res.kind;
          }}
          onClearFolder={handleClearFolder}
          isScanningFolder={isScanningFolder}
          folderName={folderName}
          folderFiles={filePaths}
          attachedFiles={attachedFiles}
          onToggleAttachFile={handleToggleAttachFile}
        />

        <input
          ref={fallbackInputRef}
          type="file"
          className="hidden"
          multiple
          webkitdirectory=""
          onChange={(e) => handleFallbackFiles(e.target.files)}
        />

        <input
          ref={singleFileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const added = handleSingleFiles(e.target.files);
            if (added.length > 0) {
              setAttachedFiles((prev) => {
                const next = new Set(prev);
                for (const p of added) next.add(p);
                return Array.from(next);
              });
            }
          }}
        />
      </main>
      </div>

      <StatusBar
        folderName={folderName}
        folderFileCount={filePaths.length}
        workspaceMode={workspaceMode}
        model={model}
        telemetry={telemetry}
        onOpenFolder={() => {
          void openFolder();
        }}
      />

      {isConnectModalOpen && (
        <Suspense fallback={null}>
          <ConnectKeysModal
            isOpen={isConnectModalOpen}
            onClose={() => setIsConnectModalOpen(false)}
            initialTab={connectModalTab}
            accountKeys={accountKeys}
            onKeysChanged={(nextKeys, nextAccountKeys) => {
              setKeysState(nextKeys);
              if (nextAccountKeys) {
                setAccountKeys(nextAccountKeys);
              }
              const hasGemini = Boolean(
                nextKeys.geminiKey.trim() || nextAccountKeys?.hasGeminiKey || accountKeys?.hasGeminiKey
              );
              const hasOpenRouter = Boolean(
                nextKeys.openrouterKey.trim() ||
                  nextAccountKeys?.hasOpenRouterKey ||
                  accountKeys?.hasOpenRouterKey
              );
              const currentProvider = splitProviderModel(model).provider;
              const isCurrentConnected =
                currentProvider === 'gemini' ? hasGemini : hasOpenRouter;

              void fetchAvailableModels(nextKeys)
                .then((models) => {
                  setDynamicModels(models);
                  if (!isCurrentConnected) {
                    const preferred =
                      (hasOpenRouter ? pickPreferredOpenRouterModel(models) : null) ||
                      models.find((m) =>
                        m.provider === 'gemini' ? hasGemini : hasOpenRouter
                      )?.id;
                    if (preferred) {
                      setModel(preferred);
                      setApiError(null);
                    }
                  }
                })
                .catch(() => undefined);

              if (isCurrentConnected) {
                setApiError(null);
              }
            }}
          />
        </Suspense>
      )}

      {artifactModalOpen && (
        <Suspense fallback={null}>
          <ArtifactViewerModal
            isOpen={artifactModalOpen}
            isLoading={artifactLoading}
            artifact={artifactDetail}
            error={artifactError}
            onClose={() => setArtifactModalOpen(false)}
          />
        </Suspense>
      )}

      {isMemoryModalOpen && (
        <Suspense fallback={null}>
          <WorkingMemoryModal
            isOpen={isMemoryModalOpen}
            onClose={() => setIsMemoryModalOpen(false)}
            workingMemory={activeWorkingMemory}
            checkpoint={activeCheckpoint}
            onSaveMemory={async (nextMemory) => {
              if (!activeSessionId) return;
              const updated = await updateSession(activeSessionId, { workingMemory: nextMemory });
              setActiveWorkingMemory(updated.workingMemory);
            }}
            onCompactNow={async () => {
              if (!activeSessionId) return { compacted: false, message: 'No active session.' };
              const { provider } = splitProviderModel(model);
              const apiKey = getApiKeyForProvider(provider);
              const result = await compactSession(activeSessionId, apiKey);
              if (result.workingMemory) {
                setActiveWorkingMemory(result.workingMemory);
              }
              if (result.session?.latestCheckpoint) {
                setActiveCheckpoint(result.session.latestCheckpoint);
              }
              return { compacted: result.compacted, message: result.message };
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
