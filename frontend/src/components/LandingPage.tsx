import { useState } from 'react';
import { ArrowRight, Check, Moon, Sun, X } from 'lucide-react';
import { PithraLogo } from './PithraLogo';
import type { Theme } from '../hooks/useTheme';

interface LandingPageProps {
  theme: Theme;
  onToggleTheme: () => void;
  onOpenHarness: () => void;
  onOpenTerms?: () => void;
}

type PreviewModelId = 'gemini' | 'claude' | 'gpt4o';

interface PreviewModelState {
  id: PreviewModelId;
  pillLabel: string;
  providerTag: string;
  sentTokens: string;
  rawTokens: string;
  savingsPct: string;
  cacheStatus: string;
  replySummary: string;
  diffPath: string;
  diffRemoved: string;
  diffAdded: string;
}

const PREVIEW_MODELS: Record<PreviewModelId, PreviewModelState> = {
  gemini: {
    id: 'gemini',
    pillLabel: 'Gemini 2.5 Pro',
    providerTag: 'google/gemini-2.5-pro',
    sentTokens: '14,752',
    rawTokens: '42,150',
    savingsPct: '-65%',
    cacheStatus: 'Prefix cached • 0ms handover',
    replySummary:
      'Mapped session compaction boundaries across 18 turns. Ready to patch sessions.ts without re-sending file history.',
    diffPath: 'server/src/Router/sessions.ts',
    diffRemoved: '- const rawHistory = await loadAllTurns(id);',
    diffAdded: '+ const ir = await loadCanonicalContext(id);',
  },
  claude: {
    id: 'claude',
    pillLabel: 'Claude 3.7 Sonnet',
    providerTag: 'openrouter/claude-3.7-sonnet',
    sentTokens: '13,490',
    rawTokens: '42,150',
    savingsPct: '-68%',
    cacheStatus: 'Context preserved • 0ms handover',
    replySummary:
      'Picked up mid-thread from Gemini. Guarding rewindSession against stale turn indices while keeping your working memory pinned.',
    diffPath: 'server/src/Router/sessions.ts',
    diffRemoved: '- if (turnIndex < 0) return next();',
    diffAdded: '+ if (!Number.isInteger(turnIndex) || turnIndex < 1) return res.status(400).end();',
  },
  gpt4o: {
    id: 'gpt4o',
    pillLabel: 'GPT-4o',
    providerTag: 'openrouter/openai/gpt-4o',
    sentTokens: '14,120',
    rawTokens: '42,150',
    savingsPct: '-66%',
    cacheStatus: 'Prefix aligned • 0ms handover',
    replySummary:
      'Verified edge cases across both Gemini and Claude edits. Compaction checkpoint #12 keeps all constraints intact.',
    diffPath: 'server/src/Engine/tokenCounter.ts',
    diffRemoved: '- return tokens.length;',
    diffAdded: '+ return Math.max(0, tokens.length - cachedPrefixCount);',
  },
};

export function LandingPage({
  theme,
  onToggleTheme,
  onOpenHarness,
  onOpenTerms,
}: LandingPageProps) {
  const [activeModel, setActiveModel] = useState<PreviewModelId>('claude');
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, active: false });
  const current = PREVIEW_MODELS[activeModel];

  const handlePreviewMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-y * 8).toFixed(2)),
      ry: Number((x * 10).toFixed(2)),
      active: true,
    });
  };

  const handlePreviewMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, active: false });
  };

  return (
    <div className="min-h-screen bg-white text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100 flex flex-col transition-colors">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-[#09090b]/90 backdrop-blur-md">
        <div className="w-full px-4 sm:px-8 lg:px-14 xl:px-20 h-16 flex items-center justify-between gap-4">
          <a
            href="#top"
            className="flex items-center gap-2.5 text-zinc-900 dark:text-zinc-100 shrink-0"
          >
            <PithraLogo className="w-6 h-4" />
            <span className="font-semibold text-base tracking-tight">Pithra</span>
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-8 text-sm text-zinc-600 dark:text-zinc-400"
          >
            <a
              href="#product"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              Product
            </a>
            <a
              href="#savings"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              Savings
            </a>
            <a
              href="#pricing"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              Pricing
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-md border border-zinc-200 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <a
              href="https://github.com/Tanmay1507/pirthra---harness"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-md border border-zinc-200 dark:border-zinc-800 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors"
            >
              GitHub
            </a>

            <button
              type="button"
              onClick={onOpenHarness}
              className="inline-flex items-center px-4 py-2 rounded-md bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 text-sm font-medium transition-colors cursor-pointer"
            >
              Open Harness
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="w-full px-4 sm:px-8 lg:px-14 xl:px-20 pt-14 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Copy */}
            <div className="lg:col-span-5 space-y-6">
              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 leading-[1.08]">
                Switch AI models mid-thread. Cut token spend by 65%.
              </h1>

              <p className="text-base sm:text-[17px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                Use Gemini for codebase exploration, Claude for surgical edits, and
                GPT-4o for final review—inside one continuous thread with zero
                re-prompting.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onOpenHarness}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors cursor-pointer"
                >
                  <span>Start Free</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <a
                  href="#pricing"
                  className="inline-flex items-center justify-center px-4 py-2.5 rounded-md border border-zinc-200 dark:border-zinc-800 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors"
                >
                  View Pricing
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-zinc-500 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Free BYOK starter tier
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Local folder &amp; VS Code edits
                </span>
              </div>
            </div>

            {/* Right Interactive 3D Workspace Stack */}
            <div
              className="lg:col-span-7 pt-4 sm:pt-6 lg:pt-0"
              style={{ perspective: '1200px' }}
              onMouseMove={handlePreviewMouseMove}
              onMouseLeave={handlePreviewMouseLeave}
            >
              <div
                className="relative transition-transform duration-200 ease-out"
                style={{
                  transformStyle: 'preserve-3d',
                  transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                }}
              >
                {/* Layer 1 (Back): Anchored Canonical IR & Working Memory */}
                <div
                  aria-hidden="true"
                  className="hidden sm:flex items-center justify-between px-4 py-2 rounded-t-lg border border-b-0 border-zinc-200 dark:border-zinc-800 bg-zinc-100/90 dark:bg-zinc-900/90 text-[11px] font-mono text-zinc-500 dark:text-zinc-400 mx-3"
                  style={{ transform: 'translateZ(0px)' }}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    CANONICAL IR • PINNED CONTEXT
                  </span>
                  <span>18 turns compacted • goal locked</span>
                </div>

                {/* Layer 2 (Middle): Interactive Model Workspace Card */}
                <div
                  className="relative border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 rounded-lg overflow-hidden shadow-lg shadow-zinc-200/50 dark:shadow-black/50"
                  style={{ transform: 'translateZ(24px)' }}
                >
                  {/* Workspace Top Bar */}
                  <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-mono text-zinc-600 dark:text-zinc-300">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span>thread: auth-session-refactor</span>
                    </div>
                    <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                      Click a model to swap in 3D
                    </span>
                  </div>

                  {/* Model Switcher Pills */}
                  <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center gap-2 bg-white dark:bg-[#09090b]">
                    {(['gemini', 'claude', 'gpt4o'] as const).map((id) => {
                      const item = PREVIEW_MODELS[id];
                      const isActive = activeModel === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setActiveModel(id)}
                          className={`px-3 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer border ${
                            isActive
                              ? 'border-emerald-500/60 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                              : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                          }`}
                        >
                          {item.pillLabel}
                        </button>
                      );
                    })}
                  </div>

                  {/* Simulated Thread Body (animates on model swap) */}
                  <div className="p-4 sm:p-5 space-y-4 text-xs">
                    {/* User Message */}
                    <div className="flex justify-end">
                      <div className="max-w-[85%] rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-3.5 py-2.5 text-zinc-800 dark:text-zinc-200">
                        Refactor <code className="font-mono text-emerald-700 dark:text-emerald-400">sessions.ts</code> to use compacted context and validate turn rewind indices.
                      </div>
                    </div>

                    {/* Active Model Reply */}
                    <div key={current.id} className="space-y-2.5 animate-pithra-swap">
                      <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                        <span>{current.providerTag}</span>
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {current.cacheStatus}
                        </span>
                      </div>

                      <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                        {current.replySummary}
                      </p>

                      {/* Inline Diff Preview */}
                      <div className="rounded-md border border-zinc-200 dark:border-zinc-800 overflow-hidden font-mono text-[11px]">
                        <div className="px-3 py-1.5 bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-zinc-600 dark:text-zinc-400">
                          <span>{current.diffPath}</span>
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Ready to apply
                          </span>
                        </div>
                        <div className="p-2.5 space-y-1 bg-white dark:bg-[#09090b]">
                          <div className="px-1.5 py-0.5 bg-red-500/10 text-red-700 dark:text-red-300">
                            {current.diffRemoved}
                          </div>
                          <div className="px-1.5 py-0.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                            {current.diffAdded}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Live Telemetry Footer */}
                  <div className="px-4 py-2.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-zinc-600 dark:text-zinc-400">
                      Sent: <strong className="text-zinc-900 dark:text-zinc-100">{current.sentTokens}</strong> / {current.rawTokens} raw tokens
                    </span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      {current.savingsPct} token overhead
                    </span>
                  </div>
                </div>

                {/* Layer 3 (Front): Floating Token-Savings Badge */}
                <div
                  className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-emerald-500/40 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm shadow-md text-[11px] font-mono text-emerald-700 dark:text-emerald-300 absolute -bottom-3 right-4"
                  style={{ transform: 'translateZ(48px)' }}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{current.savingsPct} tokens • {current.cacheStatus}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Product Capabilities — 3-Column Hairline Grid */}
        <section
          id="product"
          className="border-t border-zinc-200 dark:border-zinc-800"
        >
          <div className="w-full grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-zinc-200 dark:divide-zinc-800">
            <div className="px-4 sm:px-8 lg:px-14 xl:px-20 py-10 sm:py-12 space-y-2.5">
              <div className="text-xs font-mono text-zinc-400 dark:text-zinc-500">
                01 / ROUTING
              </div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Mid-Thread Model Switching
              </h2>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Swap between Gemini and OpenRouter models at any turn without restarting
                your conversation or losing earlier reasoning.
              </p>
            </div>

            <div className="px-4 sm:px-8 lg:px-14 xl:px-20 py-10 sm:py-12 space-y-2.5">
              <div className="text-xs font-mono text-zinc-400 dark:text-zinc-500">
                02 / WORKSPACE
              </div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Local Files &amp; Inline Diffs
              </h2>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Attach a local folder or connect the VS Code bridge. Review proposed
                edits line-by-line and apply changes with one click.
              </p>
            </div>

            <div className="px-4 sm:px-8 lg:px-14 xl:px-20 py-10 sm:py-12 space-y-2.5">
              <div className="text-xs font-mono text-zinc-400 dark:text-zinc-500">
                03 / MEMORY &amp; TOOLS
              </div>
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Working Memory &amp; MCP
              </h2>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Automatically condense long threads while pinning goals and constraints,
                and connect external MCP tool servers in seconds.
              </p>
            </div>
          </div>
        </section>

        {/* Problem -> ROI Comparison */}
        <section
          id="savings"
          className="border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/20"
        >
          <div className="w-full px-4 sm:px-8 lg:px-14 xl:px-20 py-16 sm:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 space-y-3">
              <p className="text-xs font-mono uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                Why teams switch
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                Stop paying twice for the same context.
              </h2>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Standard AI chats re-send your entire conversation on every turn and trap
                you inside one model. Pithra normalizes threads into a compact canonical
                representation so every provider picks up seamlessly.
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden bg-white dark:bg-[#09090b] divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800">
              <div className="p-6 space-y-4">
                <div className="text-xs font-mono uppercase tracking-wider text-zinc-500">
                  Standard AI Chats
                </div>
                <ul className="space-y-3 text-sm text-zinc-600 dark:text-zinc-400">
                  <li className="flex items-start gap-2.5">
                    <X className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
                    <span>42,150+ raw tokens re-sent on long threads</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <X className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
                    <span>Copy-paste context manually when switching models</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <X className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
                    <span>No live token savings or cache hit visibility</span>
                  </li>
                </ul>
              </div>

              <div className="p-6 space-y-4">
                <div className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-400 font-semibold">
                  Pithra Harness
                </div>
                <ul className="space-y-3 text-sm text-zinc-800 dark:text-zinc-200">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong className="font-mono">65%</strong> lower payload via artifact offload
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>0ms handover between Gemini &amp; OpenRouter</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>94.2% prefix cache alignment across turns</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Commercial Pricing Section */}
        <section
          id="pricing"
          className="border-t border-zinc-200 dark:border-zinc-800"
        >
          <div className="w-full px-4 sm:px-8 lg:px-14 xl:px-20 py-16 sm:py-20">
            <div className="max-w-xl mb-10 space-y-2">
              <p className="text-xs font-mono uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                Pricing
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                Start free with your own keys. Upgrade as you scale.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Starter */}
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div>
                    <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      Starter
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                      For solo builders using their own API keys.
                    </p>
                  </div>
                  <div className="text-3xl font-bold font-mono text-zinc-900 dark:text-zinc-100">
                    $0 <span className="text-xs font-normal text-zinc-500">/ month</span>
                  </div>
                  <ul className="space-y-2.5 text-xs text-zinc-600 dark:text-zinc-400 pt-2">
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      BYOK for Gemini &amp; OpenRouter
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Mid-thread model switching &amp; compaction
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Local folder &amp; inline diff edits
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={onOpenHarness}
                  className="w-full py-2.5 px-4 rounded-md border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 text-sm font-medium transition-colors cursor-pointer"
                >
                  Start Free
                </button>
              </div>

              {/* Pro */}
              <div className="rounded-lg border-2 border-emerald-600 dark:border-emerald-500 bg-white dark:bg-zinc-950 p-6 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      Pro
                    </h3>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      Most Popular
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    For daily AI coding across devices &amp; tools.
                  </p>
                  <div className="text-3xl font-bold font-mono text-zinc-900 dark:text-zinc-100">
                    $19 <span className="text-xs font-normal text-zinc-500">/ month</span>
                  </div>
                  <ul className="space-y-2.5 text-xs text-zinc-600 dark:text-zinc-400 pt-2">
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Everything in Starter
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Cloud-synced working memory &amp; artifacts
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Unlimited MCP server connections
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      AES-256-GCM encrypted key vault
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={onOpenHarness}
                  className="w-full py-2.5 px-4 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors cursor-pointer"
                >
                  Get Pro
                </button>
              </div>

              {/* Team */}
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div>
                    <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      Team
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                      For engineering teams standardizing AI workflows.
                    </p>
                  </div>
                  <div className="text-3xl font-bold font-mono text-zinc-900 dark:text-zinc-100">
                    $49 <span className="text-xs font-normal text-zinc-500">/ seat / mo</span>
                  </div>
                  <ul className="space-y-2.5 text-xs text-zinc-600 dark:text-zinc-400 pt-2">
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Everything in Pro
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Shared team threads &amp; memory presets
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Google / GitHub SSO &amp; audit logs
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Organization-wide token savings analytics
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={onOpenHarness}
                  className="w-full py-2.5 px-4 rounded-md border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 text-sm font-medium transition-colors cursor-pointer"
                >
                  Start Team Trial
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Conversion Band */}
        <section className="border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/20">
          <div className="w-full px-4 sm:px-8 lg:px-14 xl:px-20 py-14 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                Ready to stop overpaying for context?
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Connect your Gemini or OpenRouter key and run your first thread in under 60 seconds.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenHarness}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 text-sm font-medium transition-colors shrink-0 cursor-pointer"
            >
              <span>Launch Pithra Free</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </main>

      {/* Minimal 1-Row Footer */}
      <footer className="border-t border-zinc-200 dark:border-zinc-800 py-6">
        <div className="w-full px-4 sm:px-8 lg:px-14 xl:px-20 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-500">
          <div className="flex items-center gap-2">
            <PithraLogo className="w-5 h-3.5" />
            <span>© {new Date().getFullYear()} Pithra.</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#product" className="hover:text-zinc-800 dark:hover:text-zinc-300">
              Product
            </a>
            <a href="#savings" className="hover:text-zinc-800 dark:hover:text-zinc-300">
              Savings
            </a>
            <a href="#pricing" className="hover:text-zinc-800 dark:hover:text-zinc-300">
              Pricing
            </a>
            {onOpenTerms ? (
              <button
                type="button"
                onClick={onOpenTerms}
                className="hover:text-zinc-800 dark:hover:text-zinc-300 cursor-pointer"
              >
                Terms &amp; Conditions
              </button>
            ) : (
              <a href="/terms" className="hover:text-zinc-800 dark:hover:text-zinc-300">
                Terms &amp; Conditions
              </a>
            )}
            <button
              type="button"
              onClick={onOpenHarness}
              className="hover:text-zinc-800 dark:hover:text-zinc-300 cursor-pointer"
            >
              Sign in
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
