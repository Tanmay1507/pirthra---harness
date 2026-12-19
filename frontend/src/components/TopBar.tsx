import { Cpu, FolderOpen, KeyRound, LogOut, Moon, Sun, X, Zap } from 'lucide-react';
import type { AuthUserProfile } from '../api/authApi';
import type { Theme } from '../hooks/useTheme';
import type { ProviderModel, TelemetryState } from '../types/pithra';

const MODELS: { id: ProviderModel; label: string }[] = [
  { id: 'gemini:gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
  { id: 'gemini:gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
  { id: 'openrouter:anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5' },
  { id: 'openrouter:openai/gpt-4o', label: 'GPT-4o' },
  { id: 'openrouter:openai/gpt-4o-mini', label: 'GPT-4o Mini' },
  { id: 'openrouter:deepseek/deepseek-chat', label: 'DeepSeek Chat' },
];

interface TopBarProps {
  model: ProviderModel;
  onModelChange: (model: ProviderModel) => void;
  telemetry: TelemetryState;
  disabled?: boolean;
  theme: Theme;
  onToggleTheme: () => void;
  hasConnectedKey: boolean;
  onOpenConnectModal: () => void;
  user: AuthUserProfile;
  onLogout: () => void;
  folderName?: string | null;
  folderFileCount?: number;
  isScanningFolder?: boolean;
  onOpenFolder?: () => void;
  onClearFolder?: () => void;
}

export function TopBar({
  model,
  onModelChange,
  telemetry,
  disabled = false,
  theme,
  onToggleTheme,
  hasConnectedKey,
  onOpenConnectModal,
  user,
  onLogout,
  folderName = null,
  folderFileCount = 0,
  isScanningFolder = false,
  onOpenFolder,
  onClearFolder,
}: TopBarProps) {
  const options = MODELS.some((m) => m.id === model)
    ? MODELS
    : [{ id: model, label: model }, ...MODELS];

  return (
    <header className="h-14 shrink-0 border-b border-zinc-200 dark:border-zinc-800/80 px-5 flex items-center justify-between bg-white dark:bg-zinc-950 transition-colors">
      <div className="flex items-center gap-2.5">
        <Cpu className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
        <select
          value={model}
          disabled={disabled}
          onChange={(e) => onModelChange(e.target.value as ProviderModel)}
          className="bg-zinc-100 text-sm text-zinc-900 px-2.5 py-1.5 rounded-md border border-zinc-200 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 dark:bg-zinc-900 dark:text-zinc-100 dark:border-zinc-800 dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20 disabled:opacity-50 transition-colors"
          aria-label="Select model"
        >
          {options.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>

        {folderName ? (
          <div className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 text-xs">
            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            <span className="font-medium max-w-[140px] truncate" title={folderName}>
              {folderName}
            </span>
            <span className="text-[11px] font-mono opacity-75">
              ({folderFileCount})
            </span>
            {onClearFolder && (
              <button
                type="button"
                onClick={onClearFolder}
                className="p-0.5 rounded hover:bg-emerald-200/60 dark:hover:bg-emerald-500/20 transition-colors cursor-pointer"
                title="Disconnect local folder"
                aria-label="Disconnect local folder"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        ) : onOpenFolder ? (
          <button
            type="button"
            onClick={onOpenFolder}
            disabled={isScanningFolder}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-zinc-200 bg-zinc-50 hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-800 text-xs font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-emerald-500/10 dark:hover:border-emerald-500/40 dark:hover:text-emerald-300 disabled:opacity-50 transition-colors cursor-pointer"
            title="Open a local project folder (files stay on your machine unless requested)"
          >
            <FolderOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>{isScanningFolder ? 'Scanning...' : 'Open Local Folder'}</span>
          </button>
        ) : null}
      </div>

      <div className="flex items-center gap-3.5 text-xs font-mono text-zinc-600 dark:text-zinc-400">
        <span>IN: {telemetry.promptTokens.toLocaleString()}</span>
        <span>OUT: {telemetry.completionTokens.toLocaleString()}</span>
        {telemetry.cacheHit && (
          <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30 px-1.5 py-0.5 rounded-full">
            CACHE HIT
          </span>
        )}
        <span className="flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25 px-2.5 py-0.5 rounded-full">
          <Zap className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          Saved: {telemetry.tokensSaved.toLocaleString()}
          {telemetry.cumulativeSavedPct > 0 ? ` (${telemetry.cumulativeSavedPct}%)` : ''}
        </span>

        <button
          onClick={onOpenConnectModal}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-sans font-medium transition-colors cursor-pointer ${
            hasConnectedKey
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
              : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20'
          }`}
          title="Connect OpenRouter or direct API key"
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>{hasConnectedKey ? 'Connected' : 'Connect Key'}</span>
        </button>

        <button
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-zinc-200 text-xs font-sans font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
          title={`Signed in as ${user.email || user.name} — Sign out`}
        >
          <span className="max-w-24 truncate">{user.name}</span>
          <LogOut className="w-3.5 h-3.5 opacity-75" />
        </button>

        <button
          onClick={onToggleTheme}
          className="p-1.5 rounded-md border border-zinc-200 text-zinc-600 hover:text-emerald-700 hover:border-emerald-300 hover:bg-emerald-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:text-emerald-300 dark:hover:border-emerald-500/40 dark:hover:bg-emerald-500/10 transition-colors"
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}
