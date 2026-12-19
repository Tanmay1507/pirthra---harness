import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  KeyRound,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  getStoredKeys,
  maskApiKey,
  setGeminiKey,
  setOpenRouterKey,
  startOpenRouterOAuth,
  type StoredKeysState,
} from '../api/authStorage';

interface ConnectKeysModalProps {
  isOpen: boolean;
  onClose: () => void;
  onKeysChanged: (keys: StoredKeysState) => void;
}

export function ConnectKeysModal({
  isOpen,
  onClose,
  onKeysChanged,
}: ConnectKeysModalProps) {
  const [keys, setKeys] = useState<StoredKeysState>(() => getStoredKeys());
  const [showAdvanced, setShowAdvanced] = useState(Boolean(keys.geminiKey));
  const [geminiDraft, setGeminiDraft] = useState('');
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [isRedirecting, setIsRedirecting] = useState(false);

  if (!isOpen) return null;

  const refreshKeys = () => {
    const next = getStoredKeys();
    setKeys(next);
    onKeysChanged(next);
  };

  const handleConnectOpenRouter = async () => {
    setOauthError(null);
    setIsRedirecting(true);
    try {
      await startOpenRouterOAuth();
    } catch (err) {
      setIsRedirecting(false);
      setOauthError(
        err instanceof Error ? err.message : 'Unable to start OpenRouter login.'
      );
    }
  };

  const handleDisconnectOpenRouter = () => {
    setOpenRouterKey('');
    refreshKeys();
  };

  const handleSaveGeminiKey = (e: React.FormEvent) => {
    e.preventDefault();
    if (!geminiDraft.trim()) return;
    setGeminiKey(geminiDraft);
    setGeminiDraft('');
    refreshKeys();
  };

  const handleClearGeminiKey = () => {
    setGeminiKey('');
    setGeminiDraft('');
    refreshKeys();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Connect AI Models
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Primary CTA: OpenRouter OAuth PKCE */}
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/5 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  OpenRouter (Recommended)
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                  One-click OAuth for Claude, GPT-4o, Gemini, and DeepSeek with optional spending limits.
                </p>
              </div>
              {keys.openrouterKey && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 shrink-0">
                  <CheckCircle2 className="w-3 h-3" />
                  Connected
                </span>
              )}
            </div>

            {keys.openrouterKey ? (
              <div className="flex items-center justify-between gap-2 pt-1">
                <code className="text-xs font-mono text-zinc-600 dark:text-zinc-300 bg-white dark:bg-zinc-900 px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-800">
                  {maskApiKey(keys.openrouterKey)}
                </code>
                <button
                  type="button"
                  onClick={handleDisconnectOpenRouter}
                  className="inline-flex items-center gap-1.5 text-xs text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 px-2.5 py-1 rounded hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleConnectOpenRouter}
                disabled={isRedirecting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60 transition-colors cursor-pointer"
              >
                <span>{isRedirecting ? 'Redirecting to OpenRouter...' : 'Connect with OpenRouter'}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}

            {oauthError && (
              <p className="text-xs text-red-600 dark:text-red-400">{oauthError}</p>
            )}
          </div>

          {/* Secondary Option: Browser-Only Direct Gemini Key */}
          <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-medium text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-900/60 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors"
            >
              <span className="flex items-center gap-1.5">
                {showAdvanced ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
                Advanced: Use Direct Gemini API Key (Browser-Only)
              </span>
              {keys.geminiKey && (
                <span className="text-emerald-600 dark:text-emerald-400">Saved</span>
              )}
            </button>

            {showAdvanced && (
              <div className="p-4 space-y-3 border-t border-zinc-200 dark:border-zinc-800">
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Use your Google AI Studio key directly. Stored only in your browser&apos;s{' '}
                  <code className="font-mono">localStorage</code> and sent per request via HTTPS header—never saved to MongoDB.
                </p>

                {keys.geminiKey ? (
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-xs font-mono text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-900 px-2.5 py-1 rounded border border-zinc-200 dark:border-zinc-800">
                      {maskApiKey(keys.geminiKey)}
                    </code>
                    <button
                      type="button"
                      onClick={handleClearGeminiKey}
                      className="inline-flex items-center gap-1.5 text-xs text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 px-2.5 py-1 rounded hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSaveGeminiKey} className="flex gap-2">
                    <input
                      type="password"
                      value={geminiDraft}
                      onChange={(e) => setGeminiDraft(e.target.value)}
                      placeholder="AIza..."
                      autoComplete="off"
                      className="flex-1 text-xs font-mono px-3 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={!geminiDraft.trim()}
                      className="px-3 py-1.5 rounded-md text-xs font-medium bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 disabled:opacity-40 transition-colors"
                    >
                      Save
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Keys stay in your browser (<code className="font-mono">localStorage</code>) and are never persisted in Pithra&apos;s database.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
