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
    <footer className="shrink-0 border-t border-zinc-800/80 p-4 bg-zinc-950">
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
          className="flex-1 resize-none bg-zinc-900 text-zinc-100 placeholder:text-zinc-500 text-sm rounded-lg px-3.5 py-2.5 border border-zinc-800 focus:outline-none focus:border-zinc-600 max-h-40"
        />

        {isStreaming ? (
          <button
            onClick={onStop}
            className="p-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 transition-colors"
            title="Stop generating"
            aria-label="Stop generating"
          >
            <Square className="w-4 h-4" />
          </button>
        ) : (
          <button
            onClick={onSend}
            disabled={!value.trim()}
            className="p-2.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 transition-colors"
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