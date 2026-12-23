import { createHash, randomBytes } from 'node:crypto';
import { decryptSecret, encryptSecret, maskSecret } from '../../util/crypto';
import { isSafePublicUrl } from './webFetcher';

const OAUTH_TIMEOUT_MS = 10_000;
const PENDING_TTL_MS = 10 * 60 * 1000;

export interface McpOAuthMetadata {
  resource?: string;
  authorizationServer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint?: string;
  scopesSupported?: string[];
}

export interface PendingMcpOAuthState {
  userId: string;
  serverName: string;
  serverUrl: string;
  redirectUri: string;
  codeVerifier: string;
  clientId: string;
  clientSecret?: string;
  tokenEndpoint: string;
  resource?: string;
  createdAt: number;
}

export interface OAuthTokenResult {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
}

const pendingOAuthStates = new Map<string, PendingMcpOAuthState>();

function pruneExpiredStates(): void {
  const now = Date.now();
  for (const [key, value] of pendingOAuthStates.entries()) {
    if (now - value.createdAt > PENDING_TTL_MS) {
      pendingOAuthStates.delete(key);
    }
  }
}

export function savePendingMcpOAuthState(state: string, data: PendingMcpOAuthState): void {
  pruneExpiredStates();
  pendingOAuthStates.set(state, data);
}

export function consumePendingMcpOAuthState(state: string): PendingMcpOAuthState | null {
  pruneExpiredStates();
  const entry = pendingOAuthStates.get(state);
  if (!entry) return null;
  pendingOAuthStates.delete(state);
  if (Date.now() - entry.createdAt > PENDING_TTL_MS) {
    return null;
  }
  return entry;
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function parseWwwAuthenticateResourceMetadata(header: string | null): string | undefined {
  if (!header) return undefined;
  const match = header.match(/resource_metadata="([^"]+)"/i);
  return match?.[1]?.trim() || undefined;
}

async function fetchPublicJson<T>(url: string): Promise<T> {
  if (!isSafePublicUrl(url)) {
    throw new Error(`Unsafe or invalid OAuth metadata URL: ${url}`);
  }
  const res = await fetch(url, {
    method: 'GET',
    signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return (await res.json()) as T;
}

/**
 * Discovers MCP OAuth 2.1 Protected Resource Metadata (RFC 9728)
 * and Authorization Server Metadata (RFC 8414 / OIDC).
 */
export async function discoverMcpOAuthMetadata(
  serverUrl: string,
  wwwAuthenticateHeader?: string | null
): Promise<McpOAuthMetadata> {
  const parsedServer = new URL(serverUrl);
  const origin = parsedServer.origin;
  const pathname = parsedServer.pathname.replace(/\/$/, '');

  const prmCandidates: string[] = [];
  const headerMeta = parseWwwAuthenticateResourceMetadata(wwwAuthenticateHeader ?? null);
  if (headerMeta) prmCandidates.push(headerMeta);
  if (pathname && pathname !== '/') {
    prmCandidates.push(`${origin}/.well-known/oauth-protected-resource${pathname}`);
  }
  prmCandidates.push(`${origin}/.well-known/oauth-protected-resource`);

  let resource: string | undefined;
  let authorizationServer: string | undefined;
  let scopesSupported: string[] | undefined;

  for (const candidate of prmCandidates) {
    try {
      const prm = await fetchPublicJson<{
        resource?: string;
        authorization_servers?: string[];
        scopes_supported?: string[];
      }>(candidate);
      if (Array.isArray(prm.authorization_servers) && prm.authorization_servers.length > 0) {
        authorizationServer = prm.authorization_servers[0];
        resource = prm.resource ?? serverUrl;
        scopesSupported = prm.scopes_supported;
        break;
      }
    } catch {
      // Try next metadata candidate
    }
  }

  if (!authorizationServer) {
    authorizationServer = origin;
  }

  const issuerUrl = new URL(authorizationServer);
  const issuerOrigin = issuerUrl.origin;
  const issuerPath = issuerUrl.pathname.replace(/\/$/, '');

  const asCandidates: string[] = [];
  if (issuerPath && issuerPath !== '/') {
    asCandidates.push(`${issuerOrigin}/.well-known/oauth-authorization-server${issuerPath}`);
    asCandidates.push(`${issuerOrigin}/.well-known/openid-configuration${issuerPath}`);
  }
  asCandidates.push(`${issuerOrigin}/.well-known/oauth-authorization-server`);
  asCandidates.push(`${issuerOrigin}/.well-known/openid-configuration`);

  for (const candidate of asCandidates) {
    try {
      const asMeta = await fetchPublicJson<{
        authorization_endpoint?: string;
        token_endpoint?: string;
        registration_endpoint?: string;
        scopes_supported?: string[];
      }>(candidate);

      if (asMeta.authorization_endpoint && asMeta.token_endpoint) {
        if (
          !isSafePublicUrl(asMeta.authorization_endpoint) ||
          !isSafePublicUrl(asMeta.token_endpoint)
        ) {
          throw new Error('OAuth server returned an unsafe endpoint URL.');
        }
        return {
          resource,
          authorizationServer,
          authorizationEndpoint: asMeta.authorization_endpoint,
          tokenEndpoint: asMeta.token_endpoint,
          registrationEndpoint:
            asMeta.registration_endpoint && isSafePublicUrl(asMeta.registration_endpoint)
              ? asMeta.registration_endpoint
              : undefined,
          scopesSupported: scopesSupported ?? asMeta.scopes_supported,
        };
      }
    } catch {
      // Try next authorization server metadata candidate
    }
  }

  throw new Error('MCP server does not advertise valid OAuth 2.1 metadata.');
}

/**
 * Performs OAuth 2.0 Dynamic Client Registration (RFC 7591).
 */
export async function registerOAuthClient(
  registrationEndpoint: string,
  redirectUri: string
): Promise<{ clientId: string; clientSecret?: string }> {
  if (!isSafePublicUrl(registrationEndpoint)) {
    throw new Error('Unsafe OAuth registration endpoint.');
  }

  const res = await fetch(registrationEndpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      client_name: 'Pithra AI Harness',
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Dynamic client registration failed (${res.status}): ${body.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    client_id?: string;
    client_secret?: string;
  };

  if (!data.client_id) {
    throw new Error('Dynamic client registration did not return a client_id.');
  }

  return {
    clientId: data.client_id,
    clientSecret: data.client_secret,
  };
}

function parseTokenResponse(data: {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}): OAuthTokenResult {
  if (!data.access_token) {
    throw new Error(
      data.error_description || data.error || 'OAuth token endpoint did not return access_token.'
    );
  }

  const expiresAt =
    typeof data.expires_in === 'number' && Number.isFinite(data.expires_in) && data.expires_in > 0
      ? new Date(Date.now() + data.expires_in * 1000)
      : undefined;

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt,
  };
}

/**
 * Exchanges an authorization code + PKCE verifier for access & refresh tokens.
 */
export async function exchangeMcpOAuthCode(params: {
  tokenEndpoint: string;
  code: string;
  redirectUri: string;
  clientId: string;
  clientSecret?: string;
  codeVerifier: string;
  resource?: string;
}): Promise<OAuthTokenResult> {
  if (!isSafePublicUrl(params.tokenEndpoint)) {
    throw new Error('Unsafe OAuth token endpoint.');
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: params.code,
    redirect_uri: params.redirectUri,
    client_id: params.clientId,
    code_verifier: params.codeVerifier,
  });

  if (params.clientSecret) {
    body.set('client_secret', params.clientSecret);
  }
  if (params.resource) {
    body.set('resource', params.resource);
  }

  const res = await fetch(params.tokenEndpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body,
  });

  const data = (await res.json().catch(() => ({}))) as Parameters<typeof parseTokenResponse>[0];
  if (!res.ok) {
    throw new Error(
      data.error_description || data.error || `OAuth token exchange failed (HTTP ${res.status}).`
    );
  }

  return parseTokenResponse(data);
}

/**
 * Refreshes an expired or near-expiry MCP OAuth access token using the stored refresh token.
 */
export async function refreshMcpAccessToken(params: {
  tokenEndpoint: string;
  encryptedRefreshToken: string;
  clientId: string;
  encryptedClientSecret?: string;
}): Promise<OAuthTokenResult> {
  if (!isSafePublicUrl(params.tokenEndpoint)) {
    throw new Error('Unsafe OAuth token endpoint.');
  }

  const refreshToken = decryptSecret(params.encryptedRefreshToken);
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: params.clientId,
  });

  if (params.encryptedClientSecret) {
    body.set('client_secret', decryptSecret(params.encryptedClientSecret));
  }

  const res = await fetch(params.tokenEndpoint, {
    method: 'POST',
    signal: AbortSignal.timeout(OAUTH_TIMEOUT_MS),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body,
  });

  const data = (await res.json().catch(() => ({}))) as Parameters<typeof parseTokenResponse>[0];
  if (!res.ok) {
    throw new Error(
      data.error_description || data.error || `OAuth token refresh failed (HTTP ${res.status}).`
    );
  }

  return parseTokenResponse(data);
}

export function buildEncryptedOAuthFields(tokens: OAuthTokenResult): {
  encryptedAuthToken: string;
  authTokenHint: string;
  encryptedRefreshToken?: string;
  tokenExpiresAt?: Date;
} {
  return {
    encryptedAuthToken: encryptSecret(tokens.accessToken),
    authTokenHint: maskSecret(tokens.accessToken),
    ...(tokens.refreshToken ? { encryptedRefreshToken: encryptSecret(tokens.refreshToken) } : {}),
    ...(tokens.expiresAt ? { tokenExpiresAt: tokens.expiresAt } : {}),
  };
}
