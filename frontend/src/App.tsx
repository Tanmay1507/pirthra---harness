import { useEffect, useRef, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { ChatThread } from './components/ChatThread';
import { Composer } from './components/Composer';
import { ConnectKeysModal } from './components/ConnectKeysModal';
import { AuthPage } from './components/AuthPage';
import { useTheme } from './hooks/useTheme';
import { streamMessage } from './api/sseClient';
import {
  getStoredKeys,
  handleOpenRouterCallbackIfPresent,
  type StoredKeysState,
} from './api/authStorage';
import {
  createSession,
  deleteSession,
  getSession,
  listSessions,
  toSessionSummary,
  updateSession,
} from './api/sessionsApi';
import type {
  ArtifactRef,
  BackendTurn,
  ChatMessage,
  ProviderModel,
  SessionMetrics,
  SessionSummary,
  TelemetryState,
} from './types/pithra';
import { splitProviderModel, toProviderModel } from './types/pithra';

const DEFAULT_PROVIDER =
  import.meta.env.VITE_DEFAULT_PROVIDER === 'openrouter' ? 'openrouter' : 'gemini';
const DEFAULT_MODEL_ID =
  import.meta.env.VITE_DEFAULT_MODEL || 'gemini-3.5-flash-lite';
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

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [model, setModel] = useState<ProviderModel>(DEFAULT_MODEL);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetryState>(INITIAL_TELEMETRY);
  const [apiError, setApiError] = useState<string | null>(null);
  const [keysState, setKeysState] = useState<StoredKeysState>(() => getStoredKeys());
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);
  const [showAuthPage, setShowAuthPage] = useState(() => !getStoredKeys().openrouterKey);

  const streamAbortRef = useRef<AbortController | null>(null);
  const loadAbortRef = useRef<AbortController | null>(null);
  const loadSeqRef = useRef(0);

  const loadSessionById = async (id: string) => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    const seq = ++loadSeqRef.current;

    try {
      const { session, turns } = await getSession(id, controller.signal);
      if (seq !== loadSeqRef.current) return;

      const sessionModel = toProviderModel(session.activeProvider, session.activeModel);
      setModel(sessionModel);
      setMessages(turnsToMessages(turns));
      setTelemetry(metricsToTelemetry(session.metrics));
      setSessions((prev) =>
        prev.map((s) => (s.id === session._id ? toSessionSummary(session) : s))
      );
      setApiError(null);
    } catch (err) {
      if (isAbortError(err) || seq !== loadSeqRef.current) return;
      setApiError(err instanceof Error ? err.message : 'Failed to load session.');
    }
  };

  useEffect(() => {
    const controller = new AbortController();

    (async () => {
      const oauthResult = await handleOpenRouterCallbackIfPresent();
      if (oauthResult.handled) {
        if (oauthResult.connected) {
          setKeysState(getStoredKeys());
          setShowAuthPage(false);
        } else if (oauthResult.error) {
          setApiError(oauthResult.error);
        }
      }

      try {
        const list = await listSessions(controller.signal);
        const summaries = list.map(toSessionSummary);
        setSessions(summaries);
        setApiError(null);

        if (summaries.length > 0) {
          const first = summaries[0];
          setActiveSessionId(first.id);
          setModel(first.activeModel);
          await loadSessionById(first.id);
        }
      } catch (err) {
        if (isAbortError(err)) return;
        setApiError(err instanceof Error ? err.message : 'Unable to reach Pithra backend.');
      }
    })();

    return () => {
      controller.abort();
      streamAbortRef.current?.abort();
      loadAbortRef.current?.abort();
    };
  }, []);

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

  const handleOpenArtifact = (artifact: ArtifactRef) => {
    // Backend does not yet expose an artifact fetch endpoint
    console.log('Open artifact:', artifact);
  };

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;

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

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmed,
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
              title: trimmed.slice(0, 50),
              activeModel: model,
              updatedAt: new Date().toISOString(),
            }
          : s
      )
    );

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput('');
    setIsStreaming(true);

    const controller = new AbortController();
    streamAbortRef.current = controller;

    try {
      await streamMessage(
        targetSessionId,
        trimmed,
        model,
        {
          onChunk: (text) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: m.content + text } : m
              )
            );
          },
          onStatus: (_step, detail) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === userMsg.id ? { ...m, statusNote: detail } : m
              )
            );
          },
          onTelemetry: (t) => setTelemetry(t),
          onDone: () => setIsStreaming(false),
          onError: (err) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content ? `${m.content}\n\nError: ${err}` : `Error: ${err}` }
                  : m
              )
            );
            setIsStreaming(false);
          },
        },
        controller.signal
      );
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

  if (showAuthPage) {
    return (
      <AuthPage
        theme={theme}
        onToggleTheme={toggleTheme}
        onContinueAsGuest={() => setShowAuthPage(false)}
      />
    );
  }

  return (
    <div className="flex h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 font-sans overflow-hidden transition-colors">
      <Sidebar
        sessions={sessions}
        activeSessionId={activeSessionId}
        onSelectSession={handleSelectSession}
        onNewSession={handleNewSession}
        onDeleteSession={handleDeleteSession}
      />

      <main className="flex-1 flex flex-col min-w-0">
        <TopBar
          model={model}
          onModelChange={handleModelChange}
          telemetry={telemetry}
          disabled={isStreaming}
          theme={theme}
          onToggleTheme={toggleTheme}
          hasConnectedKey={Boolean(keysState.openrouterKey || keysState.geminiKey)}
          onOpenConnectModal={() => setIsConnectModalOpen(true)}
          onOpenAuthPage={() => setShowAuthPage(true)}
        />

        {apiError && (
          <div className="px-5 py-2 bg-red-50 border-b border-red-200 text-xs text-red-700 dark:bg-red-950/60 dark:border-red-900/60 dark:text-red-200 flex items-center justify-between">
            <span>{apiError}</span>
            <button
              onClick={() => setApiError(null)}
              className="text-red-600 hover:text-red-900 dark:text-red-300 dark:hover:text-red-100 ml-4"
              aria-label="Dismiss error"
            >
              Dismiss
            </button>
          </div>
        )}

        <ChatThread
          messages={messages}
          isStreaming={isStreaming}
          onOpenArtifact={handleOpenArtifact}
        />

        <Composer
          value={input}
          onChange={setInput}
          onSend={handleSend}
          onStop={handleStop}
          isStreaming={isStreaming}
        />
      </main>

      <ConnectKeysModal
        isOpen={isConnectModalOpen}
        onClose={() => setIsConnectModalOpen(false)}
        onKeysChanged={setKeysState}
      />
    </div>
  );
}
