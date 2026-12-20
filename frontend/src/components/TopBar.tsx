import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Cpu,
  FolderOpen,
  KeyRound,
  LogOut,
  Moon,
  Plus,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import type { AuthUserProfile } from '../api/authApi';
import type { Theme } from '../hooks/useTheme';
import type { StoredKeysState } from '../api/authStorage';
import type { ProviderId, ProviderModel, TelemetryState } from '../types/pithra';
import { splitProviderModel } from '../types/pithra';

export const MODELS: { id: ProviderModel; provider: ProviderId; label: string }[] = [
  { id: 'gemini:gemini-3.5-flash-lite', provider: 'gemini', label: 'Gemini 3.5 Flash-Lite' },
  { id: 'gemini:gemini-3.8-flash', provider: 'gemini', label: 'Gemini 3.8 Flash' },
  { id: 'openrouter:anthropic/claude-sonnet-4.5', provider: 'openrouter', label: 'Claude Sonnet 4.5' },
  { id: 'openrouter:openai/gpt-4o', provider: 'openrouter', label: 'GPT-4o' },
  { id: 'openrouter:openai/gpt-4o-mini', provider: 'openrouter', label: 'GPT-4o Mini' },
  { id: 'openrouter:deepseek/deepseek-chat', provider: 'openrouter', label: 'DeepSeek Chat' },
];

interface TopBarProps {
  model: ProviderModel;
  onModelChange: (model: ProviderModel) => void;
  telemetry: TelemetryState;
  disabled?: boolean;
  theme: Theme;
  onToggleTheme: () => void;
  hasConnectedKey: boolean;
  connectedKeys: StoredKeysState;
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
  connectedKeys,
  onOpenConnectModal,
  user,
  onLogout,
  folderName = null,
  folderFileCount = 0,
  isScanningFolder = false,
  onOpenFolder,
  onClearFolder,
}: TopBarProps) {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isDropdownOpen]);

  const hasGemini = Boolean(connectedKeys.geminiKey.trim());
  const hasOpenRouter = Boolean(connectedKeys.openrouterKey.trim());

  const availableModels = MODELS.filter((m) =>
    m.provider === 'gemini' ? hasGemini : hasOpenRouter
  );

  const currentProvider = splitProviderModel(model).provider;
  const isCurrentProviderConnected =
    currentProvider === 'gemini' ? hasGemini : hasOpenRouter;

  const options =
    isCurrentProviderConnected && !availableModels.some((m) => m.id === model)
      ? [{ id: model, provider: currentProvider, label: model }, ...availableModels]
      : availableModels;

  const activeOption = options.find((m) => m.id === model);

  return (
    <header className="h-14 shrink-0 border-b border-zinc-200 dark:border-zinc-800/80 px-5 flex items-center justify-between bg-white dark:bg-zinc-950 transition-colors">
      <div className="flex items-center gap-2.5">
        <div ref={dropdownRef} className="relative">
          <button
            type="button"
            disabled={disabled}
            onClick={() => setIsDropdownOpen((prev) => !prev)}
            aria-haspopup="listbox"
            aria-expanded={isDropdownOpen}
            aria-label="Select model"
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              isDropdownOpen
                ? 'border-emerald-500 ring-2 ring-emerald-500/20 bg-white text-zinc-900 dark:border-emerald-400 dark:ring-emerald-400/20 dark:bg-zinc-900 dark:text-zinc-100'
                : activeOption
                  ? 'border-zinc-200 bg-zinc-100 hover:bg-zinc-200/70 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800/80 dark:text-zinc-100'
                  : 'border-amber-300/80 bg-amber-50/80 hover:bg-amber-100/80 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:hover:bg-amber-500/20 dark:text-amber-200'
            }`}
          >
            <Cpu className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="max-w-[180px] truncate">
              {activeOption ? activeOption.label : 'Select / Add Model'}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 opacity-60 transition-transform duration-150 ${
                isDropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {isDropdownOpen && (
            <div
              role="listbox"
              className="absolute left-0 mt-1.5 w-64 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-xl p-1.5 z-50"
            >
              {options.length === 0 ? (
                <div className="px-2.5 py-2 text-xs text-zinc-500 dark:text-zinc-400">
                  No API key connected yet. Add a key to unlock models.
                </div>
              ) : (
                <div className="space-y-0.5 max-h-64 overflow-y-auto">
                  {options.map((m) => {
                    const isSelected = m.id === model;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onModelChange(m.id);
                          setIsDropdownOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left text-sm transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300 font-medium'
                            : 'text-zinc-800 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-900'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate">{m.label}</div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 capitalize">
                            {m.provider}
                          </div>
                        </div>
                        {isSelected && (
                          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className={options.length > 0 ? 'mt-1.5 pt-1.5 border-t border-zinc-200 dark:border-zinc-800' : 'mt-1'}>
                <button
                  type="button"
                  onClick={() => {
                    setIsDropdownOpen(false);
                    onOpenConnectModal();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-sm font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/15 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <div>{options.length > 0 ? 'Add Model / Manage Keys' : 'Add Model'}</div>
                    <div className="text-[11px] font-normal text-zinc-500 dark:text-zinc-400">
                      Connect Gemini or OpenRouter key
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>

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
