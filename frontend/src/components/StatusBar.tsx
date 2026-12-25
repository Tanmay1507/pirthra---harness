import { Cpu, FolderOpen, GitBranch, Zap } from 'lucide-react';
import type { ProviderModel, TelemetryState } from '../types/pithra';

interface StatusBarProps {
  folderName?: string | null;
  folderFileCount?: number;
  workspaceMode?: 'fsa' | 'fallback' | 'bridge' | null;
  model: ProviderModel;
  telemetry: TelemetryState;
  onOpenFolder?: () => void;
}

export function StatusBar({
  folderName,
  folderFileCount = 0,
  workspaceMode,
  model,
  telemetry,
  onOpenFolder,
}: StatusBarProps) {
  const workspaceLabel = folderName
    ? `${workspaceMode === 'bridge' ? 'Bridge' : 'Workspace'}: ${folderName} (${folderFileCount})`
    : 'No workspace';

  return (
    <footer className="h-6 shrink-0 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-[#141417] px-3 flex items-center justify-between gap-3 text-[11px] font-mono text-zinc-600 dark:text-zinc-400 select-none transition-colors">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenFolder}
          className="inline-flex items-center gap-1.5 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors truncate cursor-pointer"
          title={folderName ? `Connected: ${folderName}` : 'Open local folder'}
        >
          {workspaceMode === 'bridge' ? (
            <GitBranch className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <FolderOpen className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
          )}
          <span className="truncate">{workspaceLabel}</span>
        </button>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <span className="hidden sm:inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300">
          <Cpu className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
          <span className="max-w-[180px] truncate">{model}</span>
        </span>

        <span
          className={`inline-flex items-center gap-1 ${
            telemetry.cacheHit
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-zinc-500 dark:text-zinc-500'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              telemetry.cacheHit
                ? 'bg-emerald-500'
                : 'bg-zinc-400 dark:bg-zinc-600'
            }`}
          />
          <span>{telemetry.cacheHit ? 'Cache Hit' : 'Cache Miss'}</span>
        </span>

        {telemetry.cumulativeSavedPct > 0 && (
          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
            <Zap className="w-3 h-3" />
            <span>{telemetry.cumulativeSavedPct}% Saved</span>
          </span>
        )}
      </div>
    </footer>
  );
}
