import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Moon,
  Sparkles,
  Sun,
  User,
} from 'lucide-react';
import { PithraLogo } from './PithraLogo';
import type { Theme } from '../hooks/useTheme';
import { startOpenRouterOAuth } from '../api/authStorage';
import { forgotPassword, resetPassword } from '../api/authApi';

interface AuthPageProps {
  theme: Theme;
  onToggleTheme: () => void;
  initialError?: string | null;
  initialNotice?: string | null;
  initialMode?: 'signin' | 'signup';
  resetToken?: string | null;
  onClearResetToken?: () => void;
  onEmailAuth?: (payload: {
    mode: 'signin' | 'signup';
    name?: string;
    email: string;
    password: string;
  }) => Promise<void> | void;
  onGoogleAuth?: () => void;
  onGitHubAuth?: () => void;
  onBackToHome?: () => void;
  onOpenTerms?: () => void;
}

function GoogleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg className="w-4 h-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

export function AuthPage({
  theme,
  onToggleTheme,
  initialError = null,
  initialNotice = null,
  initialMode = 'signin',
  resetToken = null,
  onClearResetToken,
  onEmailAuth,
  onGoogleAuth,
  onGitHubAuth,
  onBackToHome,
  onOpenTerms,
}: AuthPageProps) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot' | 'reset'>(
    resetToken ? 'reset' : initialMode
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [notice, setNotice] = useState<string | null>(initialNotice);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === 'forgot') {
      if (!email.trim()) {
        setError('Please enter your email address.');
        return;
      }
      setIsSubmitting(true);
      try {
        const res = await forgotPassword(email.trim());
        setNotice(res.message);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to send reset email.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (mode === 'reset') {
      if (!resetToken) {
        setError('Reset token is missing or invalid.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setIsSubmitting(true);
      try {
        await resetPassword(resetToken, password);
        onClearResetToken?.();
        setPassword('');
        setConfirmPassword('');
        setMode('signin');
        setNotice('Password updated! You can now sign in with your new password.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to reset password.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!email.trim() || !password.trim()) {
      setError('Please enter both your email and password.');
      return;
    }

    if (mode === 'signup' && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    if (!onEmailAuth) {
      setNotice('Email authentication backend is not wired yet.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onEmailAuth({
        mode,
        name: mode === 'signup' ? name.trim() : undefined,
        email: email.trim(),
        password,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenRouterClick = async () => {
    setError(null);
    setNotice(null);
    setIsSubmitting(true);
    try {
      await startOpenRouterOAuth();
    } catch (err) {
      setIsSubmitting(false);
      setError(err instanceof Error ? err.message : 'Unable to start OpenRouter OAuth.');
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 flex flex-col transition-colors">
      {/* Minimal Header */}
      <header className="h-14 px-4 sm:px-6 flex items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white/80 dark:bg-zinc-950/80 backdrop-blur-xs">
        <div className="flex items-center gap-3">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          )}
          <div className="flex items-center gap-2.5">
            <PithraLogo className="w-6 h-4 shrink-0" />
            <span className="font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Pithra
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="p-1.5 rounded-md border border-zinc-200 text-zinc-600 hover:text-emerald-700 hover:border-emerald-300 hover:bg-emerald-50 dark:border-zinc-800 dark:text-zinc-400 dark:hover:text-emerald-300 dark:hover:border-emerald-500/40 dark:hover:bg-emerald-500/10 transition-colors"
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      {/* Centered Auth Card */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-zinc-900/50 shadow-xl shadow-zinc-200/40 dark:shadow-black/40 p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-1.5">
            <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              {mode === 'signin'
                ? 'Sign in to Pithra'
                : mode === 'signup'
                  ? 'Create your Pithra account'
                  : mode === 'forgot'
                    ? 'Reset your password'
                    : 'Choose a new password'}
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {mode === 'forgot'
                ? 'Enter your account email and we will send you a password reset link'
                : mode === 'reset'
                  ? 'Enter a new password (at least 8 characters) for your Pithra account'
                  : 'Token-efficient AI harness with persistent working memory & multi-model switching'}
            </p>
          </div>

          {(mode === 'signin' || mode === 'signup') && (
            <>
              {/* Mode Tabs */}
              <div className="grid grid-cols-2 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setNotice(null);
              }}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'signin'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
                setNotice(null);
              }}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              Sign Up
            </button>
          </div>

          {/* OAuth Providers: OpenRouter, Google, GitHub */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleOpenRouterClick}
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Continue with OpenRouter</span>
              <span className="ml-1 text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-emerald-700/80 text-emerald-100">
                Instant Models
              </span>
            </button>
            <p className="text-[11px] text-center text-zinc-500 dark:text-zinc-400">
              Creates your Pithra account &amp; unlocks <code className="font-mono">:free</code> models in 1 click (no credit card required)
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  if (onGoogleAuth) {
                    onGoogleAuth();
                  } else {
                    setNotice('Google OAuth backend route is not wired yet.');
                  }
                }}
                disabled={isSubmitting}
                className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800/80 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <GoogleIcon />
                <span>Google</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  if (onGitHubAuth) {
                    onGitHubAuth();
                  } else {
                    setNotice('GitHub OAuth backend route is not wired yet.');
                  }
                }}
                disabled={isSubmitting}
                className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800/80 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <GitHubIcon />
                <span>GitHub</span>
              </button>
            </div>
          </div>

          {/* Divider */}
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-zinc-200 dark:border-zinc-800" />
            </div>
            <div className="relative flex justify-center text-[11px] uppercase tracking-wider">
              <span className="px-2.5 bg-white dark:bg-zinc-900 text-zinc-400">
                or continue with email
              </span>
            </div>
          </div>
            </>
          )}

          {/* Email / Password Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    autoComplete="name"
                    className="w-full pl-9 pr-3 py-2 text-base sm:text-sm rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>
            )}

            {mode !== 'reset' && (
              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>
            )}

            {mode !== 'forgot' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    {mode === 'reset' ? 'New Password' : 'Password'}
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setMode('forgot');
                      }}
                      className="text-[11px] text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300 cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signin' ? '••••••••' : 'At least 8 characters'}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    required
                    className="w-full pl-9 pr-9 py-2 text-base sm:text-sm rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'reset' && (
              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Confirm New Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    autoComplete="new-password"
                    required
                    className="w-full pl-9 pr-3 py-2 text-base sm:text-sm rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 dark:bg-red-950/60 dark:border-red-900/60 dark:text-red-200">
                {error}
              </div>
            )}

            {notice && (
              <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800/60 dark:text-emerald-200">
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-900 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <span>
                {mode === 'signin'
                  ? 'Sign In with Email'
                  : mode === 'signup'
                    ? 'Create Account'
                    : mode === 'forgot'
                      ? 'Send Reset Link'
                      : 'Update Password'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {(mode === 'forgot' || mode === 'reset') && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  onClearResetToken?.();
                  setMode('signin');
                }}
                className="w-full text-center text-xs text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200 cursor-pointer pt-1"
              >
                Back to Sign In
              </button>
            )}
          </form>

          <p className="text-[11px] text-center text-zinc-500 dark:text-zinc-400">
            By continuing, you agree to Pithra&apos;s{' '}
            {onOpenTerms ? (
              <button
                type="button"
                onClick={onOpenTerms}
                className="underline hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
              >
                Terms &amp; Conditions
              </button>
            ) : (
              <a
                href="/terms"
                className="underline hover:text-zinc-800 dark:hover:text-zinc-200"
              >
                Terms &amp; Conditions
              </a>
            )}
            .
          </p>
        </div>
      </main>
    </div>
  );
}
