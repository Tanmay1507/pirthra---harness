import { ArrowLeft, Moon, Sun } from 'lucide-react';
import { PithraLogo } from './PithraLogo';
import type { Theme } from '../hooks/useTheme';

interface TermsPageProps {
  theme: Theme;
  onToggleTheme: () => void;
  onBack: () => void;
}

const SECTIONS = [
  {
    title: '1. Acceptance of Terms',
    body: [
      'By accessing or using Pithra ("the Service"), you agree to be bound by these Terms & Conditions. If you are using Pithra on behalf of a team or organization, you represent that you have authority to bind that organization to these terms.',
    ],
  },
  {
    title: '2. Bring Your Own Key (BYOK) & Third-Party Providers',
    body: [
      'Pithra connects to third-party AI model providers—including Google Gemini and OpenRouter—using API keys or OAuth tokens you supply. You are solely responsible for complying with the terms of service, usage policies, and billing charges of those third-party providers.',
      'Pithra does not mark up or resell third-party model token charges on BYOK plans.',
    ],
  },
  {
    title: '3. Encrypted Key Storage & Account Security',
    body: [
      'API keys saved to your Pithra account are encrypted at rest using AES-256-GCM. You are responsible for maintaining the confidentiality of your account credentials and connected API keys, and for promptly revoking keys if you suspect unauthorized access.',
    ],
  },
  {
    title: '4. Local Workspace Access & AI-Generated Code Edits',
    body: [
      'When you open a local folder or connect the VS Code bridge, files remain on your machine unless you explicitly attach them to a prompt or approve a tool request. Proposed file edits and diffs are presented for your review before being written to disk.',
      'AI-generated responses and code edits may contain errors or security issues. You are responsible for reviewing, testing, and validating all output before using it in production.',
    ],
  },
  {
    title: '5. Acceptable Use',
    body: [
      'You agree not to use Pithra to violate applicable laws, probe or bypass service rate limits, distribute malware, or infringe the intellectual property rights of others. We may suspend accounts that engage in abusive automated traffic or compromise platform stability.',
    ],
  },
  {
    title: '6. Subscriptions, Billing & Cancellation',
    body: [
      'The Starter plan is free for individual BYOK usage. Paid plans (Pro and Team) are billed in advance on a monthly or annual cycle. You may cancel or downgrade at any time, and your plan will remain active through the end of the current billing period.',
    ],
  },
  {
    title: '7. Disclaimers & Limitation of Liability',
    body: [
      'Pithra is provided "as is" and "as available" without warranties of any kind, express or implied. To the maximum extent permitted by law, Pithra and its contributors shall not be liable for any indirect, incidental, or consequential damages, including loss of data, profits, or third-party API spend.',
    ],
  },
  {
    title: '8. Changes & Contact',
    body: [
      'We may update these Terms & Conditions as Pithra evolves. Continued use of the Service after updates take effect constitutes acceptance of the revised terms. For questions, reach out via our GitHub repository.',
    ],
  },
];

export function TermsPage({ theme, onToggleTheme, onBack }: TermsPageProps) {
  return (
    <div className="min-h-screen bg-white text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100 flex flex-col transition-colors">
      <header className="sticky top-0 z-30 border-b border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-[#09090b]/90 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            <span className="text-zinc-300 dark:text-zinc-700">|</span>
            <div className="flex items-center gap-2">
              <PithraLogo className="w-5 h-3.5" />
              <span className="font-semibold text-sm tracking-tight">Pithra</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="p-1.5 rounded-md border border-zinc-200 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="space-y-3 pb-8 border-b border-zinc-200 dark:border-zinc-800">
          <p className="text-xs font-mono uppercase tracking-[0.14em] text-emerald-700 dark:text-emerald-400">
            Legal
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Terms &amp; Conditions
          </h1>
          <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
            Last updated: December 2026
          </p>
        </div>

        <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {SECTIONS.map((section) => (
            <section key={section.title} className="py-6 space-y-2.5">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {section.title}
              </h2>
              {section.body.map((paragraph) => (
                <p
                  key={paragraph}
                  className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400"
                >
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
