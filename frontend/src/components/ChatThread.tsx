import { useEffect, useRef } from 'react';
import { FileCode2 } from 'lucide-react';
import type { ArtifactRef, ChatMessage } from '../types/pithra';

interface ChatThreadProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  onOpenArtifact?: (artifact: ArtifactRef) => void;
}

export function ChatThread({
  messages,
  isStreaming,
  onOpenArtifact,
}: ChatThreadProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  if (messages.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto px-6 py-6 flex items-center justify-center">
        <p className="text-sm text-zinc-500">
          Start a thread. Switch models anytime without losing context.
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-6 py-6">
      <div className="max-w-3xl mx-auto space-y-6">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${
              msg.role === 'user' ? 'items-end' : 'items-start'
            }`}
          >
            <div
              className={`max-w-[85%] text-sm leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-zinc-800/90 text-zinc-100 rounded-lg px-4 py-2.5'
                  : 'text-zinc-200'
              }`}
            >
              {msg.content || (isStreaming ? '...' : '')}
            </div>

            {msg.artifacts && msg.artifacts.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {msg.artifacts.map((artifact) => (
                  <button
                    key={artifact.id}
                    onClick={() => onOpenArtifact?.(artifact)}
                    className="flex items-center gap-1.5 text-xs font-mono text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-2.5 py-1 rounded transition-colors"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-zinc-400" />
                    <span>{artifact.label}</span>
                    <span className="text-zinc-500">
                      ({artifact.tokenCount.toLocaleString()} tok)
                    </span>
                  </button>
                ))}
              </div>
            )}

            {msg.modelUsed && msg.role === 'assistant' && (
              <span className="text-[11px] font-mono text-zinc-500 mt-1.5">
                {msg.modelUsed}
              </span>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}