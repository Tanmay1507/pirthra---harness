import { useState, useRef } from 'react';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { ChatThread } from './components/ChatThread';
import { Composer } from './components/Composer';
import { streamMessage } from './api/sseClient';
import type {
  ArtifactRef,
  ChatMessage,
  ProviderModel,
  SessionSummary,
  TelemetryState,
} from './types/pithra';

const INITIAL_TELEMETRY: TelemetryState = {
  promptTokens: 0,
  completionTokens: 0,
  tokensSaved: 0,
  cacheHit: false,
};

export default function App() {
  const [sessions, setSessions] = useState<SessionSummary[]>([
    {
      id: 'default-session',
      title: 'New Thread',
      activeModel: 'gemini:gemini-3.5-flash-lite',
      updatedAt: new Date().toISOString(),
    },
  ]);
  const [activeSessionId, setActiveSessionId] = useState('default-session');
  const [model, setModel] = useState<ProviderModel>('gemini:gemini-3.5-flash-lite');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetryState>(INITIAL_TELEMETRY);

  const abortRef = useRef<AbortController | null>(null);

  const handleNewSession = () => {
    abortRef.current?.abort();
    const newId = crypto.randomUUID();
    const newSession: SessionSummary = {
      id: newId,
      title: 'New Thread',
      activeModel: model,
      updatedAt: new Date().toISOString(),
    };
    setSessions((prev) => [newSession, ...prev]);
    setActiveSessionId(newId);
    setMessages([]);
    setTelemetry(INITIAL_TELEMETRY);
    setIsStreaming(false);
  };

  const handleSelectSession = (id: string) => {
    if (id === activeSessionId) return;
    abortRef.current?.abort();
    setActiveSessionId(id);
    const selected = sessions.find((s) => s.id === id);
    if (selected) {
      setModel(selected.activeModel);
    }
    setMessages([]);
    setTelemetry(INITIAL_TELEMETRY);
    setIsStreaming(false);
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (id === activeSessionId) {
        if (remaining.length > 0) {
          setActiveSessionId(remaining[0].id);
        } else {
          const fallbackId = crypto.randomUUID();
          setActiveSessionId(fallbackId);
          return [
            {
              id: fallbackId,
              title: 'New Thread',
              activeModel: model,
              updatedAt: new Date().toISOString(),
            },
          ];
        }
      }
      return remaining;
    });
    if (id === activeSessionId) {
      setMessages([]);
      setTelemetry(INITIAL_TELEMETRY);
    }
  };

  const handleModelChange = (nextModel: ProviderModel) => {
    setModel(nextModel);
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSessionId ? { ...s, activeModel: nextModel } : s
      )
    );
  };

  const handleOpenArtifact = (artifact: ArtifactRef) => {
    // Wire up slide-over Artifact Drawer here
    console.log('Open artifact:', artifact);
  };

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;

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
      artifacts: [],
      createdAt: new Date().toISOString(),
    };

    // Update default title from the first message
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSessionId && s.title === 'New Thread'
          ? {
              ...s,
              title: trimmed.slice(0, 36) + (trimmed.length > 36 ? '...' : ''),
              updatedAt: new Date().toISOString(),
            }
          : s
      )
    );

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput('');
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamMessage(
        activeSessionId,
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
          onArtifact: (artifact) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, artifacts: [...(m.artifacts ?? []), artifact] }
                  : m
              )
            );
          },
          onTelemetry: (t) => setTelemetry(t),
          onDone: () => setIsStreaming(false),
          onError: (err) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: `Error: ${err}` } : m
              )
            );
            setIsStreaming(false);
          },
        },
        controller.signal
      );
    } catch {
      setIsStreaming(false);
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
  };

  return (
    <div className="flex h-screen bg-zinc-950 text-zinc-100 font-sans overflow-hidden">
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
        />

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
    </div>
  );
}