import { randomBytes, randomUUID } from 'node:crypto';
import { Router, Request, Response } from 'express';
import { encryptSecret, maskSecret } from '../../util/crypto';
import { requireEnv } from '../../util/env';
import { User } from '../DB/User';
import { CheckKind, runAutomatedChecks } from '../Engine/feedbackLoop';
import {
  callMcpTool,
  listMcpTools,
  McpHttpError,
  testHttpMcpServer,
} from '../Engine/mcpClient';
import {
  buildEncryptedOAuthFields,
  consumePendingMcpOAuthState,
  discoverMcpOAuthMetadata,
  exchangeMcpOAuthCode,
  generatePkcePair,
  registerOAuthClient,
  savePendingMcpOAuthState,
} from '../Engine/mcpOAuth';
import { executeSandboxedCode } from '../Engine/sandboxRunner';
import type { SandboxFile } from '../Engine/sandboxRunner';
import { getRuntimeConfig } from '../Engine/runtimeConfig';
import { assertSafePublicUrlWithDns, isSafePublicUrl } from '../Engine/webFetcher';
import { parseCookieHeader } from '../middleware/auth';

const MCP_OAUTH_STATE_COOKIE = 'pithra_mcp_oauth_state';

function getOAuthBaseUrl(): string {
  return (process.env.BACKEND_URL?.trim() || requireEnv('FRONTEND_URL')).replace(/\/$/, '');
}

function normalizeServerName(name?: string): string {
  return name?.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') ?? '';
}

function renderOAuthPopupHtml(payload: {
  ok: boolean;
  message: string;
  serverName?: string;
  toolCount?: number;
}): string {
  const frontendUrl = requireEnv('FRONTEND_URL').replace(/\/$/, '');
  const serialized = JSON.stringify({
    type: 'pithra-mcp-oauth-complete',
    ok: payload.ok,
    message: payload.message,
    serverName: payload.serverName,
    toolCount: payload.toolCount,
  }).replace(/</g, '\\u003c');
  const escapedMsg = payload.message
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Pithra MCP Authorization</title></head>
  <body style="font-family:system-ui,sans-serif;padding:24px;background:#09090b;color:#f4f4f5;">
    <p>${escapedMsg}</p>
    <script>
      (function () {
        var data = ${serialized};
        if (window.opener) {
          window.opener.postMessage(data, ${JSON.stringify(frontendUrl)});
          window.close();
        }
      })();
    </script>
  </body>
</html>`;
}

const router = Router();

/**
 * GET /api/tools
 * Lists available sandbox, automated check, and configured MCP tools.
 */
router.get('/', async (req: Request, res: Response): Promise<void> => {
  const mcpTools = await listMcpTools(req.user!.id);
  res.json({
    sandbox: {
      languages: ['javascript', 'typescript', 'python'],
      timeoutMs: 10_000,
    },
    automatedChecks: ['syntax', 'typecheck', 'lint', 'test', 'all'],
    mcpTools,
  });
});

const ALLOWED_SANDBOX_LANGUAGES = new Set(['javascript', 'js', 'typescript', 'ts', 'python', 'py']);
const ALLOWED_CHECK_KINDS = new Set(['syntax', 'typecheck', 'lint', 'test', 'all']);
const MAX_SANDBOX_FILES = 20;
const MAX_SANDBOX_FILE_CHARS = 100_000;
const MAX_SANDBOX_TOTAL_CHARS = 512_000;

function validateSandboxFiles(rawFiles: unknown): { ok: true; files: SandboxFile[] } | { ok: false; error: string } {
  if (rawFiles === undefined) return { ok: true, files: [] };
  if (!Array.isArray(rawFiles)) return { ok: false, error: 'files must be an array.' };
  if (rawFiles.length > MAX_SANDBOX_FILES) {
    return { ok: false, error: `Too many files (max ${MAX_SANDBOX_FILES}).` };
  }
  let totalChars = 0;
  const files: SandboxFile[] = [];
  for (const item of rawFiles) {
    if (!item || typeof item !== 'object') {
      return { ok: false, error: 'Each file must be an object with path and content.' };
    }
    const { path: filePath, content } = item as { path?: unknown; content?: unknown };
    if (typeof filePath !== 'string' || !filePath.trim() || filePath.length > 260) {
      return { ok: false, error: 'Each file must have a valid path (1-260 chars).' };
    }
    if (typeof content !== 'string' || content.length > MAX_SANDBOX_FILE_CHARS) {
      return { ok: false, error: `File "${filePath}" exceeds max size (${MAX_SANDBOX_FILE_CHARS} chars).` };
    }
    totalChars += content.length;
    if (totalChars > MAX_SANDBOX_TOTAL_CHARS) {
      return { ok: false, error: `Total sandbox payload exceeds ${MAX_SANDBOX_TOTAL_CHARS} chars.` };
    }
    files.push({ path: filePath, content });
  }
  return { ok: true, files };
}

/**
 * POST /api/tools/sandbox
 * Executes code in an isolated temporary sandbox.
 */
router.post('/sandbox', async (req: Request, res: Response): Promise<void> => {
  const runtimeCfg = getRuntimeConfig();
  if (runtimeCfg.maintenanceMode && req.userRecord?.role !== 'admin') {
    res.status(503).json({ error: runtimeCfg.maintenanceBanner || 'Service is undergoing maintenance.' });
    return;
  }
  if (!runtimeCfg.features.sandboxEnabled) {
    res.status(403).json({ error: 'Sandbox execution is currently disabled by an administrator.' });
    return;
  }

  const { language, code, files } = req.body as {
    language?: string;
    code?: string;
    files?: unknown;
  };

  if (typeof language !== 'string' || !ALLOWED_SANDBOX_LANGUAGES.has(language.toLowerCase())) {
    res.status(400).json({ error: 'Unsupported sandbox language.' });
    return;
  }
  if (typeof code !== 'string' || !code.trim() || code.length > MAX_SANDBOX_FILE_CHARS) {
    res.status(400).json({ error: `code is required and must be <= ${MAX_SANDBOX_FILE_CHARS} chars.` });
    return;
  }

  const validatedFiles = validateSandboxFiles(files);
  if (!validatedFiles.ok) {
    res.status(400).json({ error: validatedFiles.error });
    return;
  }

  const result = await executeSandboxedCode(language, code, validatedFiles.files);
  res.json(result);
});

/**
 * POST /api/tools/checks
 * Runs automated syntax, typecheck, lint, and test checks in an isolated sandbox.
 */
router.post('/checks', async (req: Request, res: Response): Promise<void> => {
  const runtimeCfg = getRuntimeConfig();
  if (runtimeCfg.maintenanceMode && req.userRecord?.role !== 'admin') {
    res.status(503).json({ error: runtimeCfg.maintenanceBanner || 'Service is undergoing maintenance.' });
    return;
  }
  if (!runtimeCfg.features.sandboxEnabled) {
    res.status(403).json({ error: 'Automated sandbox checks are currently disabled by an administrator.' });
    return;
  }

  const { files, kind } = req.body as {
    files?: unknown;
    kind?: CheckKind;
  };

  const validatedFiles = validateSandboxFiles(files);
  if (!validatedFiles.ok || validatedFiles.files.length === 0) {
    res.status(400).json({ error: validatedFiles.ok ? 'A non-empty files array is required.' : validatedFiles.error });
    return;
  }
  if (kind !== undefined && (typeof kind !== 'string' || !ALLOWED_CHECK_KINDS.has(kind))) {
    res.status(400).json({ error: 'Invalid check kind.' });
    return;
  }

  const result = await runAutomatedChecks(validatedFiles.files, kind ?? 'all');
  res.json(result);
});

/**
 * POST /api/tools/mcp/call
 * Invokes a configured MCP server tool.
 */
router.post('/mcp/call', async (req: Request, res: Response): Promise<void> => {
  if (!getRuntimeConfig().features.mcpEnabled) {
    res.status(403).json({ ok: false, error: 'MCP tools are currently disabled by an administrator.' });
    return;
  }

  const { server, tool, args } = req.body as {
    server?: string;
    tool?: string;
    args?: Record<string, unknown>;
  };

  if (typeof server !== 'string' || !server.trim() || typeof tool !== 'string' || !tool.trim()) {
    res.status(400).json({ error: 'server and tool are required.' });
    return;
  }

  try {
    const output = await callMcpTool(server, tool, args ?? {}, req.user!.id);
    res.json({ ok: true, output });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'MCP call failed.',
    });
  }
});

/**
 * GET /api/tools/mcp/servers
 * Lists the authenticated user's saved remote MCP servers (never returns raw tokens).
 */
router.get('/mcp/servers', async (req: Request, res: Response): Promise<void> => {
  const user = await User.findById(req.user!.id).select('mcpServers').lean();
  const servers = (user?.mcpServers ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    url: s.url,
    hasAuthToken: Boolean(s.encryptedAuthToken),
    authTokenHint: s.authTokenHint || '',
    enabled: s.enabled,
  }));
  res.json({ servers });
});

/**
 * POST /api/tools/mcp/servers
 * Validates, tests connection, and saves a user's remote HTTP MCP server in MongoDB.
 */
router.post('/mcp/servers', async (req: Request, res: Response): Promise<void> => {
  const { name, url, authToken } = req.body as {
    name?: string;
    url?: string;
    authToken?: string;
  };

  const cleanName = normalizeServerName(name);
  const cleanUrl = url?.trim();

  if (!cleanName || cleanName.length < 2 || cleanName.length > 32) {
    res.status(400).json({ error: 'Server name must be 2–32 characters (letters, numbers, - or _).' });
    return;
  }

  if (!getRuntimeConfig().features.mcpEnabled) {
    res.status(403).json({ error: 'MCP servers are currently disabled by an administrator.' });
    return;
  }

  if (!cleanUrl || !isSafePublicUrl(cleanUrl)) {
    res.status(400).json({ error: 'A valid public http:// or https:// MCP server URL is required.' });
    return;
  }
  try {
    await assertSafePublicUrlWithDns(cleanUrl);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Blocked unsafe MCP server URL.' });
    return;
  }

  let discoveredTools: Array<{ name: string; description?: string }> = [];
  try {
    const tools = await testHttpMcpServer(cleanUrl, authToken);
    discoveredTools = tools.map((t) => ({ name: t.name, description: t.description }));
  } catch (err) {
    if (err instanceof McpHttpError && err.status === 401 && !authToken?.trim()) {
      try {
        await discoverMcpOAuthMetadata(cleanUrl, err.wwwAuthenticate);
        res.status(401).json({
          error: 'This MCP server requires OAuth authentication.',
          requiresOAuth: true,
        });
        return;
      } catch {
        // Fall through to standard 400 error if OAuth metadata is unavailable
      }
    }
    res.status(400).json({
      error: `Failed to connect to MCP server: ${
        err instanceof Error ? err.message : 'Connection error'
      }`,
    });
    return;
  }

  const cleanToken = authToken?.trim();
  const newEntry = {
    id: randomUUID(),
    name: cleanName,
    url: cleanUrl,
    authType: cleanToken ? ('bearer' as const) : ('none' as const),
    ...(cleanToken
      ? {
          encryptedAuthToken: encryptSecret(cleanToken),
          authTokenHint: maskSecret(cleanToken),
        }
      : {}),
    enabled: true,
    createdAt: new Date(),
  };

  await User.findByIdAndUpdate(req.user!.id, {
    $push: { mcpServers: newEntry },
  });

  res.status(201).json({
    server: {
      id: newEntry.id,
      name: newEntry.name,
      url: newEntry.url,
      hasAuthToken: Boolean(cleanToken),
      authTokenHint: cleanToken ? maskSecret(cleanToken) : '',
      enabled: newEntry.enabled,
    },
    discoveredTools,
  });
});

/**
 * PATCH /api/tools/mcp/servers/:id
 * Enables or disables a saved user MCP server.
 */
router.patch('/mcp/servers/:id', async (req: Request, res: Response): Promise<void> => {
  const { enabled } = req.body as { enabled?: boolean };
  if (typeof enabled !== 'boolean') {
    res.status(400).json({ error: 'enabled boolean is required.' });
    return;
  }

  await User.updateOne(
    { _id: req.user!.id, 'mcpServers.id': req.params.id },
    { $set: { 'mcpServers.$.enabled': enabled } }
  );

  res.json({ ok: true });
});

/**
 * DELETE /api/tools/mcp/servers/:id
 * Removes a saved user MCP server.
 */
router.delete('/mcp/servers/:id', async (req: Request, res: Response): Promise<void> => {
  await User.findByIdAndUpdate(req.user!.id, {
    $pull: { mcpServers: { id: req.params.id } },
  });
  res.json({ ok: true });
});

/**
 * POST /api/tools/mcp/oauth/start
 * Discovers MCP OAuth 2.1 metadata, performs Dynamic Client Registration, and returns PKCE authUrl.
 */
router.post('/mcp/oauth/start', async (req: Request, res: Response): Promise<void> => {
  const { name, url } = req.body as { name?: string; url?: string };
  const cleanName = normalizeServerName(name);
  const cleanUrl = url?.trim();

  if (!cleanName || cleanName.length < 2 || cleanName.length > 32) {
    res.status(400).json({ error: 'Server name must be 2–32 characters (letters, numbers, - or _).' });
    return;
  }
  if (!getRuntimeConfig().features.mcpEnabled) {
    res.status(403).json({ error: 'MCP OAuth is currently disabled by an administrator.' });
    return;
  }

  if (!cleanUrl || !isSafePublicUrl(cleanUrl)) {
    res.status(400).json({ error: 'A valid public http:// or https:// MCP server URL is required.' });
    return;
  }
  try {
    await assertSafePublicUrlWithDns(cleanUrl);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Blocked unsafe MCP server URL.' });
    return;
  }

  try {
    let wwwAuth: string | null = null;
    try {
      await testHttpMcpServer(cleanUrl);
    } catch (err) {
      if (err instanceof McpHttpError) {
        wwwAuth = err.wwwAuthenticate;
      }
    }

    const meta = await discoverMcpOAuthMetadata(cleanUrl, wwwAuth);
    if (!meta.registrationEndpoint) {
      res.status(400).json({
        error: 'This MCP server does not advertise an OAuth Dynamic Client Registration endpoint.',
      });
      return;
    }

    const redirectUri = `${getOAuthBaseUrl()}/api/tools/mcp/oauth/callback`;
    const client = await registerOAuthClient(meta.registrationEndpoint, redirectUri);
    const { codeVerifier, codeChallenge } = generatePkcePair();
    const state = randomBytes(24).toString('hex');

    savePendingMcpOAuthState(state, {
      userId: req.user!.id,
      serverName: cleanName,
      serverUrl: cleanUrl,
      redirectUri,
      codeVerifier,
      clientId: client.clientId,
      clientSecret: client.clientSecret,
      tokenEndpoint: meta.tokenEndpoint,
      resource: meta.resource,
      createdAt: Date.now(),
    });

    res.cookie(MCP_OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 10 * 60 * 1000,
      path: '/',
    });

    const authUrl = new URL(meta.authorizationEndpoint);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('client_id', client.clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('state', state);
    if (meta.resource) {
      authUrl.searchParams.set('resource', meta.resource);
    }

    res.json({ authUrl: authUrl.toString() });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to start MCP OAuth flow.',
    });
  }
});

/**
 * GET /api/tools/mcp/oauth/callback
 * Exchanges the authorization code + PKCE verifier for tokens and saves the MCP server.
 */
router.get('/mcp/oauth/callback', async (req: Request, res: Response): Promise<void> => {
  const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
  const oauthErrorDesc =
    typeof req.query.error_description === 'string' ? req.query.error_description : '';
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';

  const cookies = parseCookieHeader(req.headers.cookie);
  const expectedState = cookies[MCP_OAUTH_STATE_COOKIE];
  res.clearCookie(MCP_OAUTH_STATE_COOKIE, { path: '/' });

  if (oauthError) {
    res
      .status(400)
      .send(renderOAuthPopupHtml({ ok: false, message: oauthErrorDesc || oauthError }));
    return;
  }

  if (!code || !state || !expectedState || state !== expectedState) {
    res
      .status(400)
      .send(renderOAuthPopupHtml({ ok: false, message: 'Invalid or expired MCP OAuth state.' }));
    return;
  }

  const pending = consumePendingMcpOAuthState(state);
  if (!pending || pending.userId !== req.user!.id) {
    res
      .status(400)
      .send(renderOAuthPopupHtml({ ok: false, message: 'MCP OAuth session expired.' }));
    return;
  }

  try {
    const tokens = await exchangeMcpOAuthCode({
      tokenEndpoint: pending.tokenEndpoint,
      code,
      redirectUri: pending.redirectUri,
      clientId: pending.clientId,
      clientSecret: pending.clientSecret,
      codeVerifier: pending.codeVerifier,
      resource: pending.resource,
    });

    const tools = await testHttpMcpServer(pending.serverUrl, tokens.accessToken);
    const encryptedFields = buildEncryptedOAuthFields(tokens);

    const existingUser = await User.findById(req.user!.id).select('mcpServers').lean();
    const existing = existingUser?.mcpServers?.find(
      (s) => s.url === pending.serverUrl || s.name === pending.serverName
    );

    if (existing) {
      await User.updateOne(
        { _id: req.user!.id, 'mcpServers.id': existing.id },
        {
          $set: {
            'mcpServers.$.name': pending.serverName,
            'mcpServers.$.url': pending.serverUrl,
            'mcpServers.$.authType': 'oauth',
            'mcpServers.$.encryptedAuthToken': encryptedFields.encryptedAuthToken,
            'mcpServers.$.authTokenHint': encryptedFields.authTokenHint,
            ...(encryptedFields.encryptedRefreshToken
              ? { 'mcpServers.$.encryptedRefreshToken': encryptedFields.encryptedRefreshToken }
              : {}),
            ...(encryptedFields.tokenExpiresAt
              ? { 'mcpServers.$.tokenExpiresAt': encryptedFields.tokenExpiresAt }
              : {}),
            'mcpServers.$.oauthClientId': pending.clientId,
            ...(pending.clientSecret
              ? { 'mcpServers.$.encryptedOauthClientSecret': encryptSecret(pending.clientSecret) }
              : {}),
            'mcpServers.$.oauthTokenEndpoint': pending.tokenEndpoint,
            'mcpServers.$.enabled': true,
          },
        }
      );
    } else {
      await User.findByIdAndUpdate(req.user!.id, {
        $push: {
          mcpServers: {
            id: randomUUID(),
            name: pending.serverName,
            url: pending.serverUrl,
            authType: 'oauth',
            ...encryptedFields,
            oauthClientId: pending.clientId,
            ...(pending.clientSecret
              ? { encryptedOauthClientSecret: encryptSecret(pending.clientSecret) }
              : {}),
            oauthTokenEndpoint: pending.tokenEndpoint,
            enabled: true,
            createdAt: new Date(),
          },
        },
      });
    }

    res.send(
      renderOAuthPopupHtml({
        ok: true,
        message: `Connected "${pending.serverName}" (${tools.length} tools discovered). You can close this window.`,
        serverName: pending.serverName,
        toolCount: tools.length,
      })
    );
  } catch (err) {
    res.status(400).send(
      renderOAuthPopupHtml({
        ok: false,
        message: err instanceof Error ? err.message : 'MCP OAuth authorization failed.',
      })
    );
  }
});

export default router;
