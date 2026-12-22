import { useEffect, useRef, useState } from 'react';
import {
  KeyRound,
  LogOut,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Sun,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { PithraLogo } from './PithraLogo';
import type { AuthUserProfile } from '../api/authApi';
import type { Theme } from '../hooks/useTheme';
import type { SessionSummary } from '../types/pithra';

interface SidebarProps {
  sessions: SessionSummary[];
  activeSessionId: string | null;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onDeleteSession?: (id: string) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  user: AuthUserProfile;
  onLogout: () => void;
  theme: Theme;
  onToggleTheme: () => void;
  hasConnectedKey: boolean;
  onOpenConnectModal: () => void;
  onOpenMcpModal: () => void;
}

export function Sidebar({
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen = false,
  onCloseMobile,
  user,
  onLogout,
  theme,
  onToggleTheme,
  hasConnectedKey,
  onOpenConnectModal,
  onOpenMcpModal,
}: SidebarProps) {
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const userInitial = (user.name || user.email || '?').trim().charAt(0).toUpperCase();
  const showCollapsed = isCollapsed && !isMobileOpen;

  useEffect(() => {
    if (!isSettingsOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setIsSettingsOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsSettingsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isSettingsOpen]);

  return (
    <>
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[82vw] md:static md:z-auto ${
          showCollapsed ? 'md:w-14' : 'md:w-60'
        } ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        } shrink-0 border-r border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-zinc-950 flex flex-col transition-all duration-200`}
      >
      <div
        className={`h-14 border-b border-zinc-200 dark:border-zinc-800/80 flex items-center ${
          showCollapsed ? 'justify-center px-2' : 'justify-between px-3.5'
        }`}
      >
        {!showCollapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <PithraLogo className="w-6 h-4 shrink-0" />
            <span className="font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 truncate">
              Pithra
            </span>
          </div>
        )}
        <div className="flex items-center gap-1">
          {!showCollapsed && (
            <button
              onClick={() => {
                onNewSession();
                onCloseMobile?.();
              }}
              className="p-1.5 rounded-md text-zinc-500 hover:text-emerald-700 hover:bg-emerald-50 dark:text-zinc-400 dark:hover:text-emerald-300 dark:hover:bg-emerald-500/15 transition-colors cursor-pointer"
              title="New thread"
              aria-label="New thread"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={onToggleCollapse}
            className="hidden md:inline-flex p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
          {onCloseMobile && (
            <button
              onClick={onCloseMobile}
              className="md:hidden p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
              title="Close sidebar"
              aria-label="Close sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {showCollapsed ? (
        <div className="flex-1 overflow-y-auto p-2 flex flex-col items-center gap-1">
          <button
            onClick={onNewSession}
            className="p-2 rounded-md text-zinc-500 hover:text-emerald-700 hover:bg-emerald-50 dark:text-zinc-400 dark:hover:text-emerald-300 dark:hover:bg-emerald-500/15 transition-colors cursor-pointer"
            title="New thread"
            aria-label="New thread"
          >
            <Plus className="w-4 h-4" />
          </button>
          {sessions.map((session) => {
            const isActive = session.id === activeSessionId;
            return (
              <button
                key={session.id}
                onClick={() => onSelectSession(session.id)}
                className={`p-2 rounded-md transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-emerald-50/90 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'text-zinc-500 hover:bg-zinc-100/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900/60 dark:hover:text-zinc-200'
                }`}
                title={session.title || 'Untitled thread'}
                aria-label={session.title || 'Untitled thread'}
              >
                <MessageSquare className="w-4 h-4" />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {sessions.length === 0 ? (
            <p className="px-2.5 py-4 text-xs text-zinc-500">No threads yet.</p>
          ) : (
            sessions.map((session) => {
              const isActive = session.id === activeSessionId;
              return (
                <div
                  key={session.id}
                  onClick={() => {
                    onSelectSession(session.id);
                    onCloseMobile?.();
                  }}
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
                      className="opacity-100 md:opacity-0 md:group-hover:opacity-100 p-1 rounded hover:bg-red-100 text-zinc-500 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400 transition-opacity"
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
      )}

      <div
        ref={settingsRef}
        className={`relative border-t border-zinc-200 dark:border-zinc-800/80 ${
          showCollapsed ? 'p-2 flex flex-col items-center gap-1.5' : 'p-2.5'
        }`}
      >
        {isSettingsOpen && (
          <div
            role="menu"
            className={`absolute z-50 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-xl p-1.5 space-y-0.5 ${
              showCollapsed
                ? 'left-full bottom-2 ml-2 w-52'
                : 'bottom-full left-2 right-2 mb-2'
            }`}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsSettingsOpen(false);
                onCloseMobile?.();
                onOpenConnectModal();
              }}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Add Keys</span>
              </span>
              {hasConnectedKey && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  Connected
                </span>
              )}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsSettingsOpen(false);
                onCloseMobile?.();
                onOpenMcpModal();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Add MCP Tool</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={onToggleTheme}
              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                {theme === 'dark' ? (
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-zinc-600" />
                )}
                <span>Themes</span>
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400 capitalize">
                {theme}
              </span>
            </button>

            <div className="my-1 border-t border-zinc-200 dark:border-zinc-800" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsSettingsOpen(false);
                onCloseMobile?.();
                onLogout();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/15 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        )}

        {showCollapsed ? (
          <>
            <div
              className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 flex items-center justify-center text-xs font-semibold overflow-hidden shrink-0"
              title={user.email ? `${user.name} (${user.email})` : user.name}
            >
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                userInitial
              )}
            </div>
            <button
              type="button"
              onClick={() => setIsSettingsOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={isSettingsOpen}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                isSettingsOpen
                  ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900'
              }`}
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </>
        ) : (
          <div className="flex items-center justify-between gap-2 px-1 py-0.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 flex items-center justify-center text-xs font-semibold overflow-hidden shrink-0">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  userInitial
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                  {user.name}
                </div>
                {user.email && (
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {user.email}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsSettingsOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={isSettingsOpen}
              className={`p-1.5 rounded-md transition-colors cursor-pointer shrink-0 ${
                isSettingsOpen
                  ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900'
              }`}
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
      </aside>
    </>
  );
}
