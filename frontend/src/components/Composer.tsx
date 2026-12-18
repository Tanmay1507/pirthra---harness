import { Send, Square } from 'lucide-react';

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
}

export function Composer({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
}: ComposerProps) {
  return (
    <footer className="shrink-0 border-t border-zinc-200 dark:border-zinc-800/80 p-4 bg-white dark:bg-zinc-950 transition-colors">
      <div className="max-w-3xl mx-auto flex items-end gap-2">
        <textarea
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onSend();
            }
          }}
          placeholder="Message Pithra..."
          className="flex-1 resize-none bg-zinc-100 text-zinc-900 placeholder:text-zinc-500 text-sm rounded-lg px-3.5 py-2.5 border border-zinc-200 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:bg-zinc-900 dark:text-zinc-100 dark:border-zinc-800 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 max-h-40 transition-colors"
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
            disabled={!value.trim()}
            className="p-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm disabled:opacity-40 disabled:cursor-not-allowed dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-zinc-950 transition-colors"
            title="Send message"
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        )}
      </div>
    </footer>
  );
}
