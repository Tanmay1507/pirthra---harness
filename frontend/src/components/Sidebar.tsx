import { Plus, MessageSquare, Trash2 } from 'lucide-react';
import { PithraLogo } from './PithraLogo';
import type { SessionSummary } from '../types/pithra';

interface SidebarProps {
  sessions: SessionSummary[];
  activeSessionId: string | null;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onDeleteSession?: (id: string) => void;
}

export function Sidebar({
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onDeleteSession,
}: SidebarProps) {
  return (
    <aside className="w-60 shrink-0 border-r border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-zinc-950 flex flex-col transition-colors">
      <div className="h-14 px-4 border-b border-zinc-200 dark:border-zinc-800/80 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <PithraLogo className="w-6 h-4 shrink-0" />
          <span className="font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Pithra
          </span>
        </div>
        <button
          onClick={onNewSession}
          className="p-1.5 rounded-md text-zinc-500 hover:text-emerald-700 hover:bg-emerald-50 dark:text-zinc-400 dark:hover:text-emerald-300 dark:hover:bg-emerald-500/15 transition-colors"
          title="New thread"
          aria-label="New thread"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        {sessions.length === 0 ? (
          <p className="px-2.5 py-4 text-xs text-zinc-500">No threads yet.</p>
        ) : (
          sessions.map((session) => {
            const isActive = session.id === activeSessionId;
            return (
              <div
                key={session.id}
                onClick={() => onSelectSession(session.id)}
                className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-sm cursor-pointer transition-colors border-l-2 ${
                  isActive
                    ? 'bg-emerald-50/90 text-emerald-950 border-emerald-500 font-medium dark:bg-emerald-500/10 dark:text-emerald-50 dark:border-emerald-400'
                    : 'border-transparent text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900/60 dark:hover:text-zinc-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isActive
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'opacity-60'
                    }`}
                  />
                  <span className="truncate">{session.title || 'Untitled thread'}</span>
                </div>

                {onDeleteSession && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(session.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-100 text-zinc-500 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400 transition-opacity"
                    title="Delete thread"
                    aria-label="Delete thread"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
