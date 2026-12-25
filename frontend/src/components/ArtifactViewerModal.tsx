import { useEffect, useState } from 'react';
import { Check, Copy, FileText, Loader2, X } from 'lucide-react';
import type { ArtifactDetail } from '../api/sessionsApi';

interface ArtifactViewerModalProps {
  isOpen: boolean;
  isLoading: boolean;
  artifact: ArtifactDetail | null;
  error: string | null;
  onClose: () => void;
}

export function ArtifactViewerModal({
  isOpen,
  isLoading,
  artifact,
  error,
  onClose,
}: ArtifactViewerModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    if (!artifact?.rawContent) return;
    try {
      await navigator.clipboard.writeText(artifact.rawContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard write may fail in restricted contexts
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Offloaded Artifact"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[88dvh] flex flex-col rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden"
      >
        <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
              {artifact?.label || 'Offloaded Artifact'}
            </h2>
            {artifact && (
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 shrink-0">
                {artifact.rawTokens.toLocaleString()} → {artifact.summaryTokens.toLocaleString()} tokens
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {artifact?.rawContent && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
              aria-label="Close artifact"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {isLoading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading artifact from MongoDB...</span>
            </div>
          ) : error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          ) : artifact ? (
            <>
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3 text-xs text-zinc-600 dark:text-zinc-300">
                <span className="font-semibold text-zinc-800 dark:text-zinc-100">Digest: </span>
                {artifact.compactSummary}
              </div>
              <pre className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/80 overflow-x-auto text-xs font-mono leading-relaxed text-zinc-800 dark:text-zinc-200">
                <code>{artifact.rawContent}</code>
              </pre>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
