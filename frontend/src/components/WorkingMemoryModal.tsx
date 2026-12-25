import { useEffect, useState } from 'react';
import { Brain, Check, Loader2, Sparkles, X } from 'lucide-react';
import type { Checkpoint, WorkingMemory } from '../types/pithra';

interface WorkingMemoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  workingMemory: WorkingMemory;
  checkpoint: Checkpoint | null;
  onSaveMemory: (memory: WorkingMemory) => Promise<void>;
  onCompactNow: () => Promise<{ compacted: boolean; message?: string }>;
}

export function WorkingMemoryModal({
  isOpen,
  onClose,
  workingMemory,
  checkpoint,
  onSaveMemory,
  onCompactNow,
}: WorkingMemoryModalProps) {
  const [goal, setGoal] = useState(workingMemory.goal);
  const [decisionsText, setDecisionsText] = useState(workingMemory.decisions.join('\n'));
  const [constraintsText, setConstraintsText] = useState(workingMemory.constraints.join('\n'));
  const [isSaving, setIsSaving] = useState(false);
  const [isCompacting, setIsCompacting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setGoal(workingMemory.goal);
      setDecisionsText(workingMemory.decisions.join('\n'));
      setConstraintsText(workingMemory.constraints.join('\n'));
      setStatusMsg(null);
      setErrorMsg(null);
    }
  }

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await onSaveMemory({
        goal: goal.trim(),
        decisions: decisionsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        constraints: constraintsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        activeEntities: workingMemory.activeEntities,
      });
      setStatusMsg('Working Memory saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save Working Memory.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCompact = async () => {
    setIsCompacting(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await onCompactNow();
      setStatusMsg(
        res.compacted
          ? 'Compacted older turns into a new Checkpoint and updated Working Memory.'
          : res.message || 'Nothing to compact yet.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Compaction failed.');
    } finally {
      setIsCompacting(false);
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
        aria-label="Working Memory & Checkpoint"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl overflow-hidden"
      >
        <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Brain className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Working Memory &amp; Checkpoint
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
            aria-label="Close memory inspector"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {statusMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Session Goal
            </label>
            <input
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="e.g. Build a rate-limited auth router in Express"
              className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Locked Decisions (one per line)
              </label>
              <textarea
                rows={4}
                value={decisionsText}
                onChange={(e) => setDecisionsText(e.target.value)}
                placeholder="One decision per line..."
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Constraints (one per line)
              </label>
              <textarea
                rows={4}
                value={constraintsText}
                onChange={(e) => setConstraintsText(e.target.value)}
                placeholder="One constraint per line..."
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
          </div>

          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Frozen Checkpoint {checkpoint?.compactedUpToTurnIndex ? `(up to turn #${checkpoint.compactedUpToTurnIndex})` : ''}
              </span>
              <button
                type="button"
                onClick={handleCompact}
                disabled={isCompacting}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 dark:text-emerald-300 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                {isCompacting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{isCompacting ? 'Compacting...' : 'Compact Now'}</span>
              </button>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap leading-relaxed">
              {checkpoint?.summary?.trim() || 'No checkpoint created yet. Older turns are automatically compacted as the thread grows, or you can click Compact Now.'}
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white dark:bg-emerald-500 dark:hover:bg-emerald-400 dark:text-zinc-950 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{isSaving ? 'Saving...' : 'Save Memory'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
