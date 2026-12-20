import { useEffect, useMemo, useRef, useState } from 'react';
import { FileCode2, Paperclip, Send, Square, X } from 'lucide-react';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  disabled?: boolean;
  folderName?: string | null;
  folderFiles?: string[];
  attachedFiles?: string[];
  onToggleAttachFile?: (path: string) => void;
}

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  disabled = false,
  folderName,
  folderFiles = [],
  attachedFiles = [],
  onToggleAttachFile,
}: ComposerProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const pickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [pickerOpen]);

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? folderFiles.filter((p) => p.toLowerCase().includes(q))
      : folderFiles;
    return list.slice(0, 40);
  }, [folderFiles, query]);

  return (
    <footer className="shrink-0 border-t border-zinc-200 dark:border-zinc-800/80 p-4 bg-white dark:bg-zinc-950 transition-colors">
      <div className="max-w-3xl mx-auto">
        {attachedFiles.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {attachedFiles.map((filePath) => (
              <span
                key={filePath}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 text-xs font-mono"
              >
                <FileCode2 className="w-3 h-3 shrink-0" />
                <span className="max-w-[220px] truncate" title={filePath}>
                  {filePath}
                </span>
                <button
                  type="button"
                  onClick={() => onToggleAttachFile?.(filePath)}
                  className="hover:text-emerald-950 dark:hover:text-white cursor-pointer"
                  aria-label={`Remove ${filePath}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2">
          {folderName && folderFiles.length > 0 && (
            <div className="relative" ref={pickerRef}>
              <button
                type="button"
                onClick={() => setPickerOpen((prev) => !prev)}
                disabled={isStreaming || disabled}
                className="p-2.5 rounded-lg border border-zinc-200 bg-zinc-100 hover:bg-emerald-50 hover:border-emerald-300 text-zinc-700 hover:text-emerald-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-emerald-500/10 dark:hover:border-emerald-500/40 dark:hover:text-emerald-300 disabled:opacity-40 transition-colors cursor-pointer"
                title={`Attach file from ${folderName}`}
                aria-label="Attach local file"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              {pickerOpen && (
                <div className="absolute bottom-12 left-0 z-30 w-80 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-lg overflow-hidden">
                  <div className="p-2 border-b border-zinc-200 dark:border-zinc-800">
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={`Filter files in ${folderName}...`}
                      autoFocus
                      className="w-full px-2.5 py-1.5 text-xs rounded bg-zinc-100 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="max-h-56 overflow-y-auto p-1">
                    {filteredFiles.length === 0 ? (
                      <div className="px-3 py-4 text-xs text-zinc-500 text-center">
                        No matching files
                      </div>
                    ) : (
                      filteredFiles.map((filePath) => {
                        const isSelected = attachedFiles.includes(filePath);
                        return (
                          <button
                            key={filePath}
                            type="button"
                            onClick={() => {
                              onToggleAttachFile?.(filePath);
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded text-xs font-mono flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                                : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                            }`}
                          >
                            <span className="truncate">{filePath}</span>
                            {isSelected && <span className="text-[10px] shrink-0">Added</span>}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <textarea
            rows={1}
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!disabled) {
                  onSend();
                }
              }
            }}
            placeholder={
              disabled
                ? 'Connect an API key to start chatting...'
                : folderName
                  ? `Ask about ${folderName}...`
                  : 'Message Pithra...'
            }
            className="flex-1 resize-none bg-zinc-100 text-zinc-900 placeholder:text-zinc-500 text-sm rounded-lg px-3.5 py-2.5 border border-zinc-200 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:bg-zinc-900 dark:text-zinc-100 dark:border-zinc-800 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 max-h-40 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          />

          {isStreaming ? (
            <button
              onClick={onStop}
              className="p-2.5 rounded-lg bg-zinc-200 hover:bg-zinc-300 text-zinc-900 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-zinc-100 transition-colors"
              title="Stop generating"
              aria-label="Stop generating"
            >
              <Square className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={onSend}
              disabled={disabled || (!value.trim() && attachedFiles.length === 0)}
              className="p-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm disabled:opacity-40 disabled:cursor-not-allowed dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-zinc-950 transition-colors"
              title="Send message"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </footer>
  );
}
