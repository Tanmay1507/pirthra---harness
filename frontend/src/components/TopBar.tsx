import { Cpu, Zap } from 'lucide-react';
import type { ProviderModel, TelemetryState } from '../types/pithra';

const MODELS: { id: ProviderModel; label: string }[] = [
  { id: 'gemini:gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash lite' },
  { id: 'gemini:gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  { id: 'openrouter:anthropic/claude-3.5-sonnet', label: 'Claude 3.5 Sonnet' },
  { id: 'openrouter:openai/gpt-4o-mini', label: 'GPT-4o Mini' },
];

interface TopBarProps {
  model: ProviderModel;
  onModelChange: (model: ProviderModel) => void;
  telemetry: TelemetryState;
  disabled?: boolean;
}

export function TopBar({
  model,
  onModelChange,
  telemetry,
  disabled = false,
}: TopBarProps) {
  return (
    <header className="h-14 shrink-0 border-b border-zinc-800/80 px-5 flex items-center justify-between bg-zinc-950">
      <div className="flex items-center gap-2.5">
        <Cpu className="w-4 h-4 text-zinc-400" />
        <select
          value={model}
          disabled={disabled}
          onChange={(e) => onModelChange(e.target.value as ProviderModel)}
          className="bg-zinc-900 text-sm text-zinc-100 px-2.5 py-1.5 rounded-md border border-zinc-800 focus:outline-none focus:border-zinc-600 disabled:opacity-50"
          aria-label="Select model"
        >
          {MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-4 text-xs font-mono text-zinc-400">
        <span>IN: {telemetry.promptTokens.toLocaleString()}</span>
        <span>OUT: {telemetry.completionTokens.toLocaleString()}</span>
        {telemetry.cacheHit && (
          <span className="text-zinc-300 border border-zinc-700 px-1.5 py-0.5 rounded">
            CACHE HIT
          </span>
        )}
        <span className="flex items-center gap-1 text-emerald-400">
          <Zap className="w-3.5 h-3.5" />
          Saved: {telemetry.tokensSaved.toLocaleString()}
        </span>
      </div>
    </header>
  );
}