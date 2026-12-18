import { Cpu, Moon, Sun, Zap } from 'lucide-react';
import type { Theme } from '../hooks/useTheme';
import type { ProviderModel, TelemetryState } from '../types/pithra';

const MODELS: { id: ProviderModel; label: string }[] = [
  { id: 'gemini:gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
  { id: 'gemini:gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash lite' },
  { id: 'gemini:gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  { id: 'openrouter:anthropic/claude-sonnet-4', label: 'Claude Sonnet 4' },
  { id: 'openrouter:anthropic/claude-3.5-sonnet', label: 'Claude 3.5 Sonnet' },
  { id: 'openrouter:openai/gpt-4o-mini', label: 'GPT-4o Mini' },
];

interface TopBarProps {
  model: ProviderModel;
  onModelChange: (model: ProviderModel) => void;
  telemetry: TelemetryState;
  disabled?: boolean;
  theme: Theme;
  onToggleTheme: () => void;
}

export function TopBar({
  model,
  onModelChange,
  telemetry,
  disabled = false,
  theme,
  onToggleTheme,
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
