import { PithraLogo } from './PithraLogo';

interface LoadingScreenProps {
  /** Primary status message shown beneath the logo. */
  message?: string;
  /** Optional secondary hint shown in muted text. */
  subtitle?: string;
  /** Renders as a full-viewport screen when true, or fills its flex parent when false. */
  fullScreen?: boolean;
}

/**
 * Branded loading screen for initial app boot, lazy-loaded pages, and session transitions.
 */
export function LoadingScreen({
  message = 'Loading Pithra...',
  subtitle,
  fullScreen = true,
}: LoadingScreenProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={
        fullScreen
          ? 'min-h-screen w-full bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex flex-col items-center justify-center px-6 select-none transition-colors'
          : 'flex-1 min-h-0 w-full flex flex-col items-center justify-center px-6 select-none'
      }
    >
      <div className="flex flex-col items-center gap-5">
        <div className="relative flex items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute -inset-4 rounded-full bg-emerald-500/10 dark:bg-emerald-400/10 blur-xl animate-pulse"
          />
          <PithraLogo className="relative w-12 h-8" title="Pithra" />
        </div>

        <div className="w-40 h-0.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-emerald-600 dark:bg-emerald-400 animate-[pithra-indeterminate_1.25s_ease-in-out_infinite]" />
        </div>

        <div className="flex flex-col items-center gap-1 text-center">
          <p className="text-sm font-medium tracking-tight text-zinc-700 dark:text-zinc-200">
            {message}
          </p>
          {subtitle && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">{subtitle}</p>
          )}
        </div>
      </div>
    </div>
  );
}
