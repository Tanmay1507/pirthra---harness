import { useState } from 'react';
import {
  ArrowRight,
  Box,
  Check,
  GitCompareArrows,
  Moon,
  Network,
  Sun,
} from 'lucide-react';
import { PithraLogo } from './PithraLogo';
import type { Theme } from '../hooks/useTheme';

interface LandingPageProps {
  theme: Theme;
  onToggleTheme: () => void;
  onOpenHarness: () => void;
}

type TraceTabId = 'gemini' | 'openrouter';

interface TraceTabConfig {
  id: TraceTabId;
  label: string;
  netPayload: string;
  cacheHit: string;
  latency: string;
  headerComment: string;
  lines: Array<{
    time: string;
    title: string;
    details: string[];
  }>;
  footerLeft: string;
  footerRight: string;
}

const TRACE_TABS: Record<TraceTabId, TraceTabConfig> = {
  gemini: {
    id: 'gemini',
    label: 'gemini-2.5-pro',
    netPayload: '-65%',
    cacheHit: '94.2%',
    latency: '112ms',
    headerComment: '// THREAD HANDOVER // artifact_offloader',
    lines: [
      {
        time: '01:14:02',
        title: 'POST /v1/chat/completions (Turn 01)',
        details: [
          'target: google/gemini-2.5-pro',
          'state: canonical IR offloaded -> artifact #409 (-1,840 tokens)',
        ],
      },
      {
        time: '01:14:08',
        title: 'SWAP initiated: route to openrouter/claude-3.7',
        details: ['status: context preserved via edge canonical IR'],
      },
      {
        time: '01:14:09',
        title: 'POST /v1/chat/completions (Turn 02)',
        details: [
          'result: 200 OK | prefix cached [0ms rehydration delay]',
          'payload: 14,752 / 42,150 raw tokens (65% net reduction)',
        ],
      },
    ],
    footerLeft: 'Pithra Edge Proxy v1.4.0',
    footerRight: 'Regional canonical IR store',
  },
  openrouter: {
    id: 'openrouter',
    label: 'openrouter / claude-3.7',
    netPayload: '-68%',
    cacheHit: '96.1%',
    latency: '98ms',
    headerComment: '// CACHE-SAFE ASSEMBLER // hexagonal_adapter',
    lines: [
      {
        time: '01:14:12',
        title: 'POST /v1/chat/completions (Turn 03)',
        details: [
          'target: openrouter/anthropic/claude-3.7-sonnet',
          'state: prefix aligned across provider boundary (0 rewrites)',
        ],
      },
      {
        time: '01:14:15',
        title: 'COMPACTION triggered: turns 1..6 -> summary IR #12',
        details: ['status: 9,420 raw tokens condensed to 1,180 canonical tokens'],
      },
      {
        time: '01:14:16',
        title: 'STREAM 200 OK (Turn 03 complete)',
        details: [
          'result: cache hit verified | 0ms rehydration delay',
          'payload: 13,490 / 42,150 raw tokens (68% net reduction)',
        ],
      },
    ],
    footerLeft: 'Pithra Edge Proxy v1.4.0',
    footerRight: 'Hexagonal transport active',
  },
};

export function LandingPage({
  theme,
  onToggleTheme,
  onOpenHarness,
}: LandingPageProps) {
  const [activeTab, setActiveTab] = useState<TraceTabId>('gemini');
  const currentTrace = TRACE_TABS[activeTab];

  return (
    <div className="min-h-screen bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 flex flex-col transition-colors">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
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
              href="#architecture"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              Architecture
            </a>
            <a
              href="#benchmarks"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              Benchmarks
            </a>
            <a
              href="#documentation"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              Documentation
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
              className="p-2 rounded-lg border border-zinc-200 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors"
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <a
              href="https://github.com/Tanmay1507/pirthra---harness"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors"
            >
              GitHub
            </a>

            <button
              type="button"
              onClick={onOpenHarness}
              className="inline-flex items-center px-4 py-2 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 text-sm font-medium transition-colors cursor-pointer"
            >
              Open Harness
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Copy */}
            <div className="lg:col-span-6 space-y-6">
              <p className="text-xs font-mono font-semibold uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                Enterprise Developer Infrastructure
              </p>

              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 leading-[1.08]">
                Lossless model switching.
                <br />
                65% lower token overhead.
              </h1>

              <p className="text-base sm:text-[17px] leading-relaxed text-zinc-600 dark:text-zinc-400 max-w-xl">
                Lossless canonical intermediate representation (IR) and a three-stage
                token-reduction pipeline across Gemini, OpenRouter, and OpenAI. Swap
                model endpoints mid-thread without context rehydration or payload
                duplication.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={onOpenHarness}
                  className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 text-sm font-medium transition-colors cursor-pointer"
                >
                  Launch Harness
                </button>

                <a
                  href="#architecture"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors"
                >
                  Read IR Spec
                  <ArrowRight className="w-4 h-4" />
                </a>
              </div>

              <p className="text-xs font-mono text-zinc-500 dark:text-zinc-500 pt-1">
                v1.4.0-enterprise • MIT License • Production ready
              </p>
            </div>

            {/* Right Interactive Trace Card */}
            <div className="lg:col-span-6">
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 shadow-sm overflow-hidden">
                {/* Provider Tabs */}
                <div className="grid grid-cols-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
                  {(['gemini', 'openrouter'] as const).map((tabId) => {
                    const tab = TRACE_TABS[tabId];
                    const isActive = activeTab === tabId;
                    return (
                      <button
                        key={tabId}
                        type="button"
                        onClick={() => setActiveTab(tabId)}
                        className={`px-4 py-3 text-xs font-mono font-medium text-center transition-colors border-b-2 cursor-pointer ${
                          isActive
                            ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border-emerald-600 dark:border-emerald-400'
                            : 'text-zinc-500 dark:text-zinc-400 border-transparent hover:text-zinc-800 dark:hover:text-zinc-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* Telemetry Strip */}
                <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  <span>
                    Net Payload:{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      {currentTrace.netPayload}
                    </strong>
                  </span>
                  <span className="text-zinc-300 dark:text-zinc-700">|</span>
                  <span>
                    Cache Hit:{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      {currentTrace.cacheHit}
                    </strong>
                  </span>
                  <span className="text-zinc-300 dark:text-zinc-700">|</span>
                  <span>
                    Latency:{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      {currentTrace.latency}
                    </strong>
                  </span>
                </div>

                {/* Trace Body */}
                <div className="p-4 sm:p-5 bg-zinc-50/40 dark:bg-zinc-950/60 font-mono text-xs leading-relaxed space-y-4">
                  <div className="text-zinc-400 dark:text-zinc-500">
                    {currentTrace.headerComment}
                  </div>

                  {currentTrace.lines.map((entry) => (
                    <div key={entry.time + entry.title} className="space-y-0.5">
                      <div className="flex items-start gap-3">
                        <span className="text-zinc-400 dark:text-zinc-500 shrink-0">
                          {entry.time}
                        </span>
                        <span className="text-zinc-900 dark:text-zinc-100 font-medium">
                          {entry.title}
                        </span>
                      </div>
                      {entry.details.map((detail) => (
                        <div
                          key={detail}
                          className="pl-4 sm:pl-[68px] text-zinc-600 dark:text-zinc-400 break-words"
                        >
                          {detail}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>

                {/* Card Footer */}
                <div className="px-4 py-2.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  <span>{currentTrace.footerLeft}</span>
                  <span>{currentTrace.footerRight}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Architecture 3-Column Strip */}
        <section
          id="architecture"
          className="border-t border-zinc-200 dark:border-zinc-800/80"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
              <div className="space-y-3">
                <div className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-300">
                  <Box className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  01 / Artifact Offloader
                </h2>
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Deduplicates and strips redundant context, offloading tool outputs and
                  schemas to edge canonical IR to minimize raw token ingest.
                </p>
              </div>

              <div className="space-y-3">
                <div className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-300">
                  <GitCompareArrows className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  02 / Cache-Safe Assembler
                </h2>
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Reassembles multi-provider prompt fragments at the edge, preserving
                  exact prefix alignment to guarantee cache hits across heterogeneous
                  model endpoints.
                </p>
              </div>

              <div className="space-y-3">
                <div className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-300">
                  <Network className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  03 / Hexagonal Adapters
                </h2>
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Unified transport layer mapping conversation trees across Gemini,
                  OpenRouter, and OpenAI with zero API lock-in or handover penalty.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Benchmarks Section */}
        <section
          id="benchmarks"
          className="border-t border-zinc-200 dark:border-zinc-800/80 bg-zinc-50/60 dark:bg-zinc-900/30"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <p className="text-xs font-mono font-semibold uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                  Benchmarks
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                  Measured token efficiency across multi-turn agent threads
                </h2>
              </div>
              <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                20-turn coding session • Local folder + tool artifacts
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5">
                <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                  Net Token Reduction
                </div>
                <div className="mt-2 text-3xl font-bold font-mono text-emerald-700 dark:text-emerald-400">
                  65.0%
                </div>
                <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
                  14,752 actual tokens sent vs. 42,150 raw conversation tokens.
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5">
                <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                  Prefix Cache Hit Rate
                </div>
                <div className="mt-2 text-3xl font-bold font-mono text-zinc-900 dark:text-zinc-100">
                  94.2%
                </div>
                <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
                  Stable prompt prefixes preserved across compaction &amp; model swaps.
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-5">
                <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                  Handover Rehydration Delay
                </div>
                <div className="mt-2 text-3xl font-bold font-mono text-zinc-900 dark:text-zinc-100">
                  0ms
                </div>
                <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
                  Switch between Gemini and OpenRouter mid-thread without rebuilding state.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Documentation / Pipeline Spec */}
        <section
          id="documentation"
          className="border-t border-zinc-200 dark:border-zinc-800/80"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-3">
              <p className="text-xs font-mono font-semibold uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                Documentation
              </p>
              <h2 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                Three-stage canonical IR pipeline
              </h2>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Every turn is normalized into a provider-agnostic canonical IR, compacted
                when token thresholds are crossed, and streamed over SSE with live
                telemetry.
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  title: 'Bring Your Own Key (BYOK)',
                  desc: 'Connect your Gemini API key or OpenRouter OAuth token directly in the workspace.',
                },
                {
                  title: 'Local Folder Context',
                  desc: 'Attach files from your local project directory into any turn without uploading your repo.',
                },
                {
                  title: 'Automatic Compaction',
                  desc: 'Older turns condense cleanly past threshold while keeping recent reasoning intact.',
                },
                {
                  title: 'Artifact Inspection',
                  desc: 'Large payloads offload to addressable artifacts so your active prompt stays lean.',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-1.5"
                >
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {item.title}
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Pricing Section */}
        <section
          id="pricing"
          className="border-t border-zinc-200 dark:border-zinc-800/80 bg-zinc-50/60 dark:bg-zinc-900/30"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
            <div className="max-w-xl mb-8">
              <p className="text-xs font-mono font-semibold uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
                Pricing
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                Start with BYOK for free, scale to teams
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 flex flex-col justify-between space-y-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      Developer (BYOK)
                    </h3>
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                      MIT Open Core
                    </span>
                  </div>
                  <div className="text-3xl font-bold font-mono text-zinc-900 dark:text-zinc-100">
                    $0{' '}
                    <span className="text-xs font-normal text-zinc-500">/ forever</span>
                  </div>
                  <ul className="space-y-2 text-xs text-zinc-600 dark:text-zinc-400 pt-2">
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Unlimited Gemini &amp; OpenRouter model switching
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Context compaction &amp; artifact offloading
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Local folder attachment &amp; live token telemetry
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onOpenHarness}
                  className="w-full py-2.5 px-4 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 text-sm font-medium transition-colors cursor-pointer"
                >
                  Launch Harness
                </button>
              </div>

              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 flex flex-col justify-between space-y-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      Enterprise Edge
                    </h3>
                    <span className="text-xs font-mono text-zinc-500">Custom SLA</span>
                  </div>
                  <div className="text-3xl font-bold font-mono text-zinc-900 dark:text-zinc-100">
                    Custom
                  </div>
                  <ul className="space-y-2 text-xs text-zinc-600 dark:text-zinc-400 pt-2">
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Dedicated regional canonical IR store
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      SSO (Google / GitHub) &amp; audit logging
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      Custom compaction thresholds &amp; retention policies
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onOpenHarness}
                  className="w-full py-2.5 px-4 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 text-sm font-medium transition-colors cursor-pointer"
                >
                  Open Harness
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-zinc-200 dark:border-zinc-800/80 py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-500">
          <div className="flex items-center gap-2">
            <PithraLogo className="w-5 h-3.5" />
            <span>© {new Date().getFullYear()} Pithra. MIT License.</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#architecture" className="hover:text-zinc-800 dark:hover:text-zinc-300">
              Architecture
            </a>
            <a href="#benchmarks" className="hover:text-zinc-800 dark:hover:text-zinc-300">
              Benchmarks
            </a>
            <a href="#documentation" className="hover:text-zinc-800 dark:hover:text-zinc-300">
              Docs
            </a>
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
