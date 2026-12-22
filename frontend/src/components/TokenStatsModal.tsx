import { useEffect } from 'react';
import { BarChart3, X, Zap } from 'lucide-react';
import type { SessionSummary, TelemetryState } from '../types/pithra';

interface TokenStatsModalProps {
  isOpen: boolean;
  onClose: () => void;
  telemetry: TelemetryState;
  sessions: SessionSummary[];
}

export function TokenStatsModal({
  isOpen,
  onClose,
  telemetry,
  sessions,
}: TokenStatsModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const totalCurrent =
    telemetry.promptTokens + telemetry.completionTokens + telemetry.cachedTokens + telemetry.tokensSaved;
  const maxCurrentBar = Math.max(
    1,
    telemetry.promptTokens,
    telemetry.completionTokens,
    telemetry.cachedTokens,
    telemetry.tokensSaved
  );

  const currentBars = [
    {
      label: 'Input (IN)',
      value: telemetry.promptTokens,
      color: 'bg-zinc-500 dark:bg-zinc-400',
    },
    {
      label: 'Output (OUT)',
      value: telemetry.completionTokens,
      color: 'bg-zinc-700 dark:bg-zinc-200',
    },
    {
      label: 'Cached',
      value: telemetry.cachedTokens,
      color: 'bg-emerald-400/80 dark:bg-emerald-500/70',
    },
    {
      label: 'Tokens Saved',
      value: telemetry.tokensSaved,
      color: 'bg-emerald-600 dark:bg-emerald-400',
    },
  ];

  // Aggregate metrics across all sessions
  let totalRawAll = 0;
  let totalActualAll = 0;
  let totalUsdSavedAll = 0;

  for (const s of sessions) {
    if (!s.metrics) continue;
    totalRawAll += s.metrics.rawConversationTokens ?? 0;
    totalActualAll += s.metrics.actualSentTokens ?? 0;
    totalUsdSavedAll += s.metrics.estimatedUsdSaved ?? 0;
  }

  const totalSavedAll = Math.max(0, totalRawAll - totalActualAll);
  const overallSavedPct =
    totalRawAll > 0 ? Number(Math.min(100, (totalSavedAll / totalRawAll) * 100).toFixed(1)) : 0;

  const recentSessions = sessions
    .filter((s) => s.metrics && (s.metrics.rawConversationTokens > 0 || s.metrics.actualSentTokens > 0))
    .slice(0, 6);

  const maxSessionTokens = Math.max(
    1,
    ...recentSessions.map((s) =>
      Math.max(s.metrics?.rawConversationTokens ?? 0, s.metrics?.actualSentTokens ?? 0)
    )
  );

  // Donut gauge math
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const clampedPct = Math.min(100, Math.max(0, telemetry.cumulativeSavedPct));
  const strokeDashoffset = circumference - (clampedPct / 100) * circumference;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Token Statistics & Savings"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden"
      >
        <div className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Token Statistics &amp; Savings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
            aria-label="Close statistics"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Summary KPIs across all sessions */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">All Raw Tokens</div>
              <div className="mt-1 text-sm sm:text-base font-mono font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {totalRawAll.toLocaleString()}
              </div>
            </div>
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Actual Sent</div>
              <div className="mt-1 text-sm sm:text-base font-mono font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                {totalActualAll.toLocaleString()}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 p-3">
              <div className="flex items-center justify-between gap-1 text-[11px] text-emerald-700 dark:text-emerald-300">
                <span>Total Saved</span>
                <span className="font-mono font-medium">{overallSavedPct}%</span>
              </div>
              <div className="mt-1 text-sm sm:text-base font-mono font-semibold text-emerald-800 dark:text-emerald-200 truncate">
                {totalSavedAll.toLocaleString()}
              </div>
            </div>
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Est. USD Saved</div>
              <div className="mt-1 text-sm sm:text-base font-mono font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                ${totalUsdSavedAll.toFixed(4)}
              </div>
            </div>
          </div>

          {/* Current Thread Charts */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-900/30 p-3.5 sm:p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Current Thread Token Breakdown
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

              <div className="space-y-2.5">
                {currentBars.map((bar) => {
                  const widthPct =
                    totalCurrent > 0
                      ? Math.max(bar.value > 0 ? 3 : 0, (bar.value / maxCurrentBar) * 100)
                      : 0;
                  return (
                    <div key={bar.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-600 dark:text-zinc-400">{bar.label}</span>
                        <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
                          {bar.value.toLocaleString()}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-zinc-200/70 dark:bg-zinc-800/80 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${bar.color}`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-900/30 p-3.5 sm:p-4 flex flex-col items-center justify-center text-center gap-2">
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Current Savings Rate
              </span>
              <div className="relative w-24 h-24 flex items-center justify-center">
                <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96">
                  <circle
                    cx="48"
                    cy="48"
                    r={radius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="7"
                    className="text-zinc-200 dark:text-zinc-800"
                  />
                  <circle
                    cx="48"
                    cy="48"
                    r={radius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    className="text-emerald-600 dark:text-emerald-400 transition-all duration-300"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-base font-mono font-bold text-zinc-900 dark:text-zinc-100">
                    {telemetry.cumulativeSavedPct}%
                  </span>
                </div>
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
                <Zap className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span>{telemetry.tokensSaved.toLocaleString()} tokens saved</span>
              </div>
            </div>
          </div>

          {/* Cross-Session Bar Chart */}
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-900/30 p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Recent Threads: Raw vs. Actual Sent
              </span>
              <div className="flex items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-zinc-300 dark:bg-zinc-700" />
                  Raw
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-400" />
                  Actual Sent
                </span>
              </div>
            </div>

            {recentSessions.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4 text-center">
                Send a message to start tracking per-thread token graphs.
              </p>
            ) : (
              <div className="space-y-2.5">
                {recentSessions.map((s) => {
                  const raw = s.metrics?.rawConversationTokens ?? 0;
                  const actual = s.metrics?.actualSentTokens ?? 0;
                  const rawPct = Math.max(raw > 0 ? 3 : 0, (raw / maxSessionTokens) * 100);
                  const actualPct = Math.max(actual > 0 ? 3 : 0, (actual / maxSessionTokens) * 100);
                  return (
                    <div key={s.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-zinc-700 dark:text-zinc-300 font-medium">
                          {s.title || 'Untitled thread'}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
                          {actual.toLocaleString()} / {raw.toLocaleString()}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-1.5 w-full rounded-full bg-zinc-200/70 dark:bg-zinc-800/80 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-zinc-300 dark:bg-zinc-700 transition-all duration-300"
                            style={{ width: `${rawPct}%` }}
                          />
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-zinc-200/70 dark:bg-zinc-800/80 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400 transition-all duration-300"
                            style={{ width: `${actualPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
