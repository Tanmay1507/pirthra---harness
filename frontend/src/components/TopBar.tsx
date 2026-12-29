import { useEffect, useRef, useState } from 'react';
import { ArrowRight, BarChart3, Bug, ChevronDown, ExternalLink, Folder, Menu, MessageCircle, Zap } from 'lucide-react';
import { DISCORD_INVITE_URL, GITHUB_ISSUES_URL } from '../config/links';
import { PithraLogo } from './PithraLogo';
import { TokenStatsModal } from './TokenStatsModal';
import type { SessionSummary, TelemetryState } from '../types/pithra';

interface TopBarProps {
  telemetry: TelemetryState;
  sessions: SessionSummary[];
  activeTitle?: string;
  onOpenMobileSidebar?: () => void;
}

export function TopBar({
  telemetry,
  sessions,
  activeTitle,
  onOpenMobileSidebar,
}: TopBarProps) {
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const [isStatsModalOpen, setIsStatsModalOpen] = useState(false);
  const statsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isStatsOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (statsRef.current && !statsRef.current.contains(e.target as Node)) {
        setIsStatsOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsStatsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isStatsOpen]);

  const totalTokens = telemetry.promptTokens + telemetry.completionTokens;

  return (
    <header className="h-11 shrink-0 border-b border-zinc-200 dark:border-zinc-800/80 px-3 sm:px-4 flex items-center justify-between gap-2 bg-zinc-50 dark:bg-[#18181b] transition-colors">
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        {onOpenMobileSidebar && (
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="md:hidden p-1.5 rounded-md text-zinc-600 hover:text-zinc-900 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
            title="Open threads"
            aria-label="Open threads"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        <div className="flex items-center gap-2">
          <PithraLogo className="w-5 h-3.5 shrink-0" />
          <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Pithra
          </span>
        </div>
      </div>

      <div className="hidden sm:flex items-center justify-center gap-1.5 min-w-0 flex-1 px-4">
        <Folder className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300 truncate max-w-md">
          {activeTitle || 'New Pithra Session'}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {DISCORD_INVITE_URL && (
          <a
            href={DISCORD_INVITE_URL}
            target="_blank"
            rel="noreferrer"
            title="Join Discord community"
            aria-label="Join Discord community"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-xs font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors"
          >
            <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="hidden sm:inline">Discord</span>
          </a>
        )}

        <a
          href={GITHUB_ISSUES_URL}
          target="_blank"
          rel="noreferrer"
          title="Report a bug or share feedback on GitHub Issues"
          aria-label="Report a bug or share feedback on GitHub Issues"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-xs font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors"
        >
          <Bug className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span className="hidden sm:inline">Feedback</span>
          <ExternalLink className="w-3 h-3 opacity-50 hidden md:inline shrink-0" />
        </a>

        <div ref={statsRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setIsStatsOpen((prev) => !prev)}
          aria-haspopup="dialog"
          aria-expanded={isStatsOpen}
          aria-label="Token statistics"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
            isStatsOpen
              ? 'border-emerald-500 ring-2 ring-emerald-500/20 bg-white text-zinc-900 dark:border-emerald-400 dark:ring-emerald-400/20 dark:bg-zinc-900 dark:text-zinc-100'
              : 'border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>Statistics</span>
          {telemetry.tokensSaved > 0 && (
            <span className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 font-mono text-[10px]">
              <Zap className="w-2.5 h-2.5" />
              {telemetry.cumulativeSavedPct > 0
                ? `${telemetry.cumulativeSavedPct}%`
                : telemetry.tokensSaved.toLocaleString()}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 opacity-60 transition-transform duration-150 ${
              isStatsOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isStatsOpen && (
          <div
            role="dialog"
            aria-label="Token statistics"
            className="absolute right-0 mt-2 w-72 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-xl p-3.5 z-50 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Token Statistics
              </span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                  telemetry.cacheHit
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                    : 'bg-zinc-100 text-zinc-500 border-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:border-zinc-800'
                }`}
              >
                {telemetry.cacheHit ? 'CACHE HIT' : 'CACHE MISS'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 px-2.5 py-2">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Input (IN)</div>
                <div className="mt-0.5 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                  {telemetry.promptTokens.toLocaleString()}
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 px-2.5 py-2">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Output (OUT)</div>
                <div className="mt-0.5 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                  {telemetry.completionTokens.toLocaleString()}
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 px-2.5 py-2">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Cached</div>
                <div className="mt-0.5 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                  {telemetry.cachedTokens.toLocaleString()}
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 px-2.5 py-2">
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Total Used</div>
                <div className="mt-0.5 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                  {totalTokens.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-emerald-200/80 dark:border-emerald-500/25 bg-emerald-50/70 dark:bg-emerald-500/10 px-3 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 font-medium text-emerald-800 dark:text-emerald-300">
                  <Zap className="w-3.5 h-3.5" />
                  Tokens Saved
                </span>
                <span className="font-mono font-semibold text-emerald-800 dark:text-emerald-300">
                  {telemetry.tokensSaved.toLocaleString()}
                  {telemetry.cumulativeSavedPct > 0
                    ? ` (${telemetry.cumulativeSavedPct}%)`
                    : ''}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-emerald-200/70 dark:bg-emerald-950 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400 transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.max(0, telemetry.cumulativeSavedPct))}%`,
                  }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setIsStatsOpen(false);
                setIsStatsModalOpen(true);
              }}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-xs font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <span>Read more</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        </div>
      </div>

      <TokenStatsModal
        isOpen={isStatsModalOpen}
        onClose={() => setIsStatsModalOpen(false)}
        telemetry={telemetry}
        sessions={sessions}
      />
    </header>
  );
}
