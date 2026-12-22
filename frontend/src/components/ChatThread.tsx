import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, FileCode2, FolderOpen, Info, KeyRound } from 'lucide-react';
import { MarkdownMessage } from './MarkdownMessage';
import { PithraLogo } from './PithraLogo';
import type { ArtifactRef, ChatMessage } from '../types/pithra';

interface ChatThreadProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  onOpenArtifact?: (artifact: ArtifactRef) => void;
  folderName?: string | null;
  folderFileCount?: number;
  onOpenFolder?: () => void;
  hasConnectedKey?: boolean;
  onOpenConnectModal?: () => void;
}

const USER_PREVIEW_CHARS = 300;
const USER_PREVIEW_LINES = 6;

function getTruncatedUserPreview(content: string): { isLong: boolean; preview: string } {
  const lines = content.split('\n');
  const hasTooManyLines = lines.length > USER_PREVIEW_LINES;
  const hasTooManyChars = content.length > USER_PREVIEW_CHARS;

  if (!hasTooManyLines && !hasTooManyChars) {
    return { isLong: false, preview: content };
  }

  let preview = hasTooManyLines ? lines.slice(0, USER_PREVIEW_LINES).join('\n') : content;
  if (preview.length > USER_PREVIEW_CHARS) {
    preview = preview.slice(0, USER_PREVIEW_CHARS).trimEnd();
  }
  return { isLong: true, preview: `${preview}...` };
}

function UserMessageContent({ content }: { content: string }) {
  const [expanded, setExpanded] = useState(false);
  const { isLong, preview } = getTruncatedUserPreview(content);

  if (!isLong) {
    return <>{content}</>;
  }

  return (
    <div>
      <div>{expanded ? content : preview}</div>
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-900 dark:text-emerald-300 dark:hover:text-emerald-100 transition-colors cursor-pointer"
      >
        {expanded ? (
          <>
            <span>Show less</span>
            <ChevronUp className="w-3.5 h-3.5" />
          </>
        ) : (
          <>
            <span>Read more</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </>
        )}
      </button>
    </div>
  );
}

export function ChatThread({
  messages,
  isStreaming,
  onOpenArtifact,
  folderName,
  folderFileCount = 0,
  onOpenFolder,
  hasConnectedKey = true,
  onOpenConnectModal,
}: ChatThreadProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  if (messages.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 flex flex-col items-center justify-center gap-3">
        <PithraLogo className="w-14 h-9" title="Pithra" />
        <span className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-[#F3F5F4]">
          Pithra
        </span>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 text-center max-w-md">
          {hasConnectedKey
            ? 'Start a thread. Switch models anytime without losing context.'
            : 'Connect a Gemini or OpenRouter API key to start chatting.'}
        </p>
        {!hasConnectedKey && onOpenConnectModal && (
          <button
            type="button"
            onClick={onOpenConnectModal}
            className="mt-1 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium shadow-sm dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-zinc-950 transition-colors cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
            <span>Connect Model</span>
          </button>
        )}
        {onOpenFolder && (
          <div className="mt-2 flex flex-col items-center gap-1.5">
            {folderName ? (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 text-xs font-medium">
                <FolderOpen className="w-3.5 h-3.5" />
                <span>
                  Connected: <span className="font-semibold">{folderName}</span> ({folderFileCount} files)
                </span>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onOpenFolder}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-zinc-200 bg-white hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-800 text-xs font-medium text-zinc-700 shadow-xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-emerald-500/10 dark:hover:border-emerald-500/40 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Open Local Folder</span>
                </button>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-500 text-center">
                  Zero install. Files stay on your machine unless requested.
                </span>
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 sm:py-6">
      <div className="max-w-3xl mx-auto space-y-4 sm:space-y-6">
        {messages.map((msg, idx) => {
          const isLast = idx === messages.length - 1;
          return (
            <div
              key={msg.id}
              className={`flex flex-col min-w-0 ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`min-w-0 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'max-w-[92%] sm:max-w-[85%] whitespace-pre-wrap bg-emerald-50 border border-emerald-200/70 text-zinc-900 dark:bg-emerald-950/45 dark:border-emerald-800/50 dark:text-zinc-100 rounded-lg px-3.5 sm:px-4 py-2.5'
                    : msg.content
                      ? 'max-w-full sm:max-w-[85%] text-zinc-800 dark:text-zinc-200'
                      : 'max-w-full sm:max-w-[85%] text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {msg.role === 'assistant' && msg.content ? (
                  <MarkdownMessage content={msg.content} />
                ) : msg.role === 'user' ? (
                  <UserMessageContent content={msg.content} />
                ) : (
                  msg.content || (isStreaming && isLast ? '...' : '')
                )}
              </div>

              {msg.statusNote && (
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-700 bg-emerald-50/80 border border-emerald-200/70 dark:text-emerald-300 dark:bg-emerald-500/10 dark:border-emerald-500/20 px-2 py-0.5 rounded-md mt-1.5">
                  <Info className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{msg.statusNote}</span>
                </div>
              )}

              {msg.artifacts && msg.artifacts.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {msg.artifacts.map((artifact) => (
                    <button
                      key={artifact.id}
                      onClick={() => onOpenArtifact?.(artifact)}
                      className="flex items-center gap-1.5 text-xs font-mono text-zinc-700 bg-zinc-100 hover:bg-emerald-50 hover:text-emerald-800 border border-zinc-200 hover:border-emerald-300 dark:text-zinc-300 dark:bg-zinc-900 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-200 dark:border-zinc-800 dark:hover:border-emerald-500/40 px-2.5 py-1 rounded transition-colors"
                    >
                      <FileCode2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{artifact.label}</span>
                      {artifact.tokenCount !== undefined && (
                        <span className="text-zinc-500">
                          ({artifact.tokenCount.toLocaleString()} tok)
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {msg.modelUsed && msg.role === 'assistant' && (
                <span className="text-[11px] font-mono text-emerald-700/80 dark:text-emerald-400/80 mt-1.5">
                  {msg.modelUsed}
                </span>
              )}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
