import type { ProviderId } from '../types/pithra';

const OPENROUTER_KEY_STORAGE = 'pithra_openrouter_key';
const GEMINI_KEY_STORAGE = 'pithra_gemini_key';
const PKCE_VERIFIER_STORAGE = 'pithra_or_pkce_verifier';

export interface StoredKeysState {
  openrouterKey: string;
  geminiKey: string;
}

export function getStoredKeys(): StoredKeysState {
  try {
    return {
      openrouterKey: localStorage.getItem(OPENROUTER_KEY_STORAGE) || '',
      geminiKey: localStorage.getItem(GEMINI_KEY_STORAGE) || '',
    };
  } catch {
    return { openrouterKey: '', geminiKey: '' };
  }
}

export function getApiKeyForProvider(provider: ProviderId): string | undefined {
  const keys = getStoredKeys();
  const raw = provider === 'openrouter' ? keys.openrouterKey : keys.geminiKey;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function setOpenRouterKey(key: string): void {
  const trimmed = key.trim();
  if (trimmed) {
    localStorage.setItem(OPENROUTER_KEY_STORAGE, trimmed);
  } else {
    localStorage.removeItem(OPENROUTER_KEY_STORAGE);
  }
}

export function setGeminiKey(key: string): void {
  const trimmed = key.trim();
  if (trimmed) {
    localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
  } else {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  }
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 10) return '••••••••';
  return `${trimmed.slice(0, 6)}••••${trimmed.slice(-4)}`;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createCodeChallenge(verifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(verifier);
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  return base64UrlEncode(new Uint8Array(digest));
}

/**
 * Initiates the OpenRouter OAuth PKCE flow by redirecting to OpenRouter's auth page.
 */
export async function startOpenRouterOAuth(): Promise<void> {
  if (!window.crypto?.subtle) {
    throw new Error('Web Crypto API is required for OpenRouter OAuth (use HTTPS or localhost).');
  }

  const randomBytes = new Uint8Array(32);
  window.crypto.getRandomValues(randomBytes);
  const verifier = base64UrlEncode(randomBytes);
  const challenge = await createCodeChallenge(verifier);

  sessionStorage.setItem(PKCE_VERIFIER_STORAGE, verifier);

  const callbackUrl = `${window.location.origin}${window.location.pathname}`;
  const authUrl = new URL('https://openrouter.ai/auth');
  authUrl.searchParams.set('callback_url', callbackUrl);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  window.location.assign(authUrl.toString());
}

export interface OpenRouterCallbackResult {
  handled: boolean;
  connected?: boolean;
  error?: string;
}

/**
 * Exchanges an OpenRouter OAuth `?code=...` parameter for a user-scoped API key.
 * Stores the key exclusively in browser `localStorage`.
 */
export async function handleOpenRouterCallbackIfPresent(): Promise<OpenRouterCallbackResult> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  if (!code) {
    return { handled: false };
  }

  const verifier = sessionStorage.getItem(PKCE_VERIFIER_STORAGE);
  sessionStorage.removeItem(PKCE_VERIFIER_STORAGE);

  // Clean `?code=...` from the browser address bar immediately
  url.searchParams.delete('code');
  window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);

  if (!verifier) {
    return {
      handled: true,
      connected: false,
      error: 'OpenRouter login session expired. Please try connecting again.',
    };
  }

  try {
    const res = await fetch('https://openrouter.ai/api/v1/auth/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        code_verifier: verifier,
        code_challenge_method: 'S256',
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      return {
        handled: true,
        connected: false,
        error: `OpenRouter key exchange failed (${res.status}): ${text || 'Unknown error'}`,
      };
    }

    const data = (await res.json()) as { key?: string };
    if (!data.key) {
      return {
        handled: true,
        connected: false,
        error: 'OpenRouter did not return an API key.',
      };
    }

    setOpenRouterKey(data.key);
    return { handled: true, connected: true };
  } catch (err) {
    return {
      handled: true,
      connected: false,
      error: err instanceof Error ? err.message : 'Network error during OpenRouter OAuth.',
    };
  }
}
