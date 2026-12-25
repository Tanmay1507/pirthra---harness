import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Types } from 'mongoose';
import { decryptSecret } from '../../util/crypto';
import { IUserMcpServer, User } from '../DB/User';
import { buildEncryptedOAuthFields, refreshMcpAccessToken } from './mcpOAuth';
import { isSafePublicUrl } from './webFetcher';

export class McpHttpError extends Error {
  public readonly status: number;
  public readonly wwwAuthenticate: string | null;

  constructor(status: number, wwwAuthenticate: string | null) {
    super(`HTTP ${status}`);
    this.name = 'McpHttpError';
    this.status = status;
    this.wwwAuthenticate = wwwAuthenticate;
  }
}

export interface McpServerConfig {
  name: string;
  transport: 'http' | 'stdio';
  url?: string;
  headers?: Record<string, string>;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
}

export interface McpToolDefinition {
  server: string;
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id?: number | string;
  result?: unknown;
  error?: { code?: number; message?: string; data?: unknown };
}

const MCP_TIMEOUT_MS = 10_000;

async function resolveUserMcpAuthToken(
  userId: Types.ObjectId | string,
  server: IUserMcpServer
): Promise<string | undefined> {
  const isNearExpiry =
    Boolean(server.tokenExpiresAt) &&
    new Date(server.tokenExpiresAt!).getTime() <= Date.now() + 60_000;

  if (
    (isNearExpiry || !server.encryptedAuthToken) &&
    server.encryptedRefreshToken &&
    server.oauthTokenEndpoint &&
    server.oauthClientId
  ) {
    try {
      const refreshed = await refreshMcpAccessToken({
        tokenEndpoint: server.oauthTokenEndpoint,
        encryptedRefreshToken: server.encryptedRefreshToken,
        clientId: server.oauthClientId,
        encryptedClientSecret: server.encryptedOauthClientSecret,
      });

      const encrypted = buildEncryptedOAuthFields(refreshed);
      await User.updateOne(
        { _id: userId, 'mcpServers.id': server.id },
        {
          $set: {
            'mcpServers.$.encryptedAuthToken': encrypted.encryptedAuthToken,
            'mcpServers.$.authTokenHint': encrypted.authTokenHint,
            ...(encrypted.encryptedRefreshToken
              ? { 'mcpServers.$.encryptedRefreshToken': encrypted.encryptedRefreshToken }
              : {}),
            ...(encrypted.tokenExpiresAt
              ? { 'mcpServers.$.tokenExpiresAt': encrypted.tokenExpiresAt }
              : {}),
          },
        }
      );

      return refreshed.accessToken;
    } catch (err) {
      console.warn(`[Pithra MCP] Failed to refresh OAuth token for "${server.name}":`, err);
    }
  }

  if (server.encryptedAuthToken) {
    try {
      return decryptSecret(server.encryptedAuthToken);
    } catch {
      return undefined;
    }
  }

  return undefined;
}

/**
 * Loads global MCP servers plus any enabled HTTP MCP servers saved by the user.
 */
export async function loadMcpServers(
  userId?: Types.ObjectId | string
): Promise<McpServerConfig[]> {
  const globalServers: McpServerConfig[] = [];

  const envJson = process.env.MCP_SERVERS_JSON?.trim();
  if (envJson) {
    try {
      const parsed = JSON.parse(envJson) as unknown;
      if (Array.isArray(parsed)) globalServers.push(...(parsed as McpServerConfig[]));
    } catch {
      console.warn('[Pithra MCP] Invalid MCP_SERVERS_JSON environment variable.');
    }
  } else {
    const configPath = path.resolve(process.cwd(), 'mcp.config.json');
    try {
      const raw = await fs.readFile(configPath, 'utf8');
      const parsed = JSON.parse(raw) as { servers?: McpServerConfig[] } | McpServerConfig[];
      if (Array.isArray(parsed)) globalServers.push(...parsed);
      else if (Array.isArray(parsed.servers)) globalServers.push(...parsed.servers);
    } catch {
      // No mcp.config.json configured — expected when no global MCP servers are attached
    }
  }

  if (!userId) return globalServers;

  try {
    const user = await User.findById(userId).select('mcpServers').lean();
    const userServers: McpServerConfig[] = [];
    for (const s of user?.mcpServers ?? []) {
      if (!s.enabled || !isSafePublicUrl(s.url)) continue;
      const headers: Record<string, string> = {};
      const token = await resolveUserMcpAuthToken(userId, s);
      if (token) {
        headers.Authorization = token.toLowerCase().startsWith('bearer ')
          ? token
          : `Bearer ${token}`;
      }
      userServers.push({
        name: s.name,
        transport: 'http',
        url: s.url,
        headers,
      });
    }
    return [...globalServers, ...userServers];
  } catch {
    return globalServers;
  }
}

async function postHttpRpcFrame(
  url: string,
  headers: Record<string, string>,
  payload: Record<string, unknown>
): Promise<{ rpc: JsonRpcResponse | null; sessionId?: string }> {
  const res = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(MCP_TIMEOUT_MS),
    redirect: 'follow',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: JSON.stringify(payload),
  });

  if (res.url && !isSafePublicUrl(res.url)) {
    throw new Error('Blocked unsafe MCP redirect target.');
  }

  if (!res.ok) {
    throw new McpHttpError(res.status, res.headers.get('www-authenticate'));
  }

  const sessionId = res.headers.get('mcp-session-id') ?? undefined;
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const bodyText = await res.text();
  if (!bodyText.trim()) {
    return { rpc: null, sessionId };
  }

  let rpc: JsonRpcResponse;
  if (contentType.includes('text/event-stream')) {
    const dataLine = bodyText
      .split(/\r?\n/)
      .find((l) => l.startsWith('data:'))
      ?.slice(5)
      .trim();
    if (!dataLine) {
      return { rpc: null, sessionId };
    }
    rpc = JSON.parse(dataLine) as JsonRpcResponse;
  } else {
    rpc = JSON.parse(bodyText) as JsonRpcResponse;
  }

  return { rpc, sessionId };
}

async function sendHttpJsonRpc(
  server: McpServerConfig,
  method: string,
  params: Record<string, unknown> = {},
  id: number = 1
): Promise<unknown> {
  if (!server.url) {
    throw new Error(`MCP HTTP server "${server.name}" is missing a url.`);
  }

  const baseHeaders = server.headers ?? {};

  // Try direct call first (fast path for stateless MCP servers)
  try {
    const { rpc } = await postHttpRpcFrame(server.url, baseHeaders, {
      jsonrpc: '2.0',
      id,
      method,
      params,
    });
    if (rpc?.error) {
      throw new Error(rpc.error.message || `MCP RPC error (${rpc.error.code ?? 'unknown'})`);
    }
    if (rpc) return rpc.result;
  } catch (err) {
    if (err instanceof McpHttpError && err.status === 401) {
      throw err;
    }
    // Fall back to stateful Streamable HTTP initialize + Mcp-Session-Id handshake
  }

  const initRes = await postHttpRpcFrame(server.url, baseHeaders, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'pithra-harness', version: '1.0.0' },
    },
  });

  const sessionHeaders: Record<string, string> = {
    ...baseHeaders,
    ...(initRes.sessionId ? { 'Mcp-Session-Id': initRes.sessionId } : {}),
  };

  await postHttpRpcFrame(server.url, sessionHeaders, {
    jsonrpc: '2.0',
    method: 'notifications/initialized',
  }).catch(() => undefined);

  const { rpc } = await postHttpRpcFrame(server.url, sessionHeaders, {
    jsonrpc: '2.0',
    id: id + 1,
    method,
    params,
  });

  if (!rpc) {
    throw new Error(`MCP server "${server.name}" returned an empty response.`);
  }
  if (rpc.error) {
    throw new Error(rpc.error.message || `MCP RPC error (${rpc.error.code ?? 'unknown'})`);
  }

  return rpc.result;
}

async function sendStdioJsonRpc(
  server: McpServerConfig,
  requests: Array<{ id?: number; method: string; params?: Record<string, unknown> }>,
  targetId: number
): Promise<unknown> {
  if (!server.command) {
    throw new Error(`MCP stdio server "${server.name}" is missing a command.`);
  }

  return new Promise((resolve, reject) => {
    const child = spawn(server.command!, server.args ?? [], {
      env: { ...process.env, ...(server.env ?? {}) },
      shell: false,
      windowsHide: true,
    });

    let buffer = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        reject(new Error(`MCP stdio server "${server.name}" timed out.`));
      }
    }, MCP_TIMEOUT_MS);

    child.stdout?.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const msg = JSON.parse(trimmed) as JsonRpcResponse;
          if (msg.id === targetId) {
            clearTimeout(timer);
            settled = true;
            child.kill();
            if (msg.error) {
              reject(new Error(msg.error.message || 'MCP stdio error'));
            } else {
              resolve(msg.result);
            }
            return;
          }
        } catch {
          // Ignore non-JSON stdout lines
        }
      }
    });

    child.on('error', (err) => {
      if (!settled) {
        clearTimeout(timer);
        settled = true;
        reject(err);
      }
    });

    child.on('close', () => {
      if (!settled) {
        clearTimeout(timer);
        settled = true;
        reject(new Error(`MCP stdio server "${server.name}" closed before responding.`));
      }
    });

    for (const req of requests) {
      const payload: Record<string, unknown> = {
        jsonrpc: '2.0',
        method: req.method,
        ...(req.id !== undefined ? { id: req.id } : {}),
        ...(req.params ? { params: req.params } : {}),
      };
      child.stdin?.write(`${JSON.stringify(payload)}\n`);
    }
  });
}

/**
 * Lists all tools across configured MCP servers (global + per-user).
 */
export async function listMcpTools(
  userId?: Types.ObjectId | string
): Promise<McpToolDefinition[]> {
  const servers = await loadMcpServers(userId);
  if (!servers.length) return [];

  const allTools: McpToolDefinition[] = [];

  await Promise.all(
    servers.map(async (server) => {
      try {
        let result: { tools?: Array<{ name: string; description?: string; inputSchema?: Record<string, unknown> }> };

        if (server.transport === 'http') {
          result = (await sendHttpJsonRpc(server, 'tools/list', {}, 1)) as typeof result;
        } else {
          result = (await sendStdioJsonRpc(
            server,
            [
              {
                id: 1,
                method: 'initialize',
                params: {
                  protocolVersion: '2024-11-05',
                  capabilities: {},
                  clientInfo: { name: 'pithra-harness', version: '1.0.0' },
                },
              },
              { method: 'notifications/initialized' },
              { id: 2, method: 'tools/list', params: {} },
            ],
            2
          )) as typeof result;
        }

        for (const t of result?.tools ?? []) {
          allTools.push({
            server: server.name,
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          });
        }
      } catch (err) {
        console.warn(`[Pithra MCP] Failed to list tools from "${server.name}":`, err);
      }
    })
  );

  return allTools;
}

/**
 * Tests a single remote HTTP MCP server and returns its discovered tools.
 */
export async function testHttpMcpServer(
  url: string,
  authToken?: string
): Promise<McpToolDefinition[]> {
  if (!isSafePublicUrl(url)) {
    throw new Error('MCP URL must be a valid public http:// or https:// URL.');
  }
  const headers: Record<string, string> = {};
  if (authToken?.trim()) {
    const t = authToken.trim();
    headers.Authorization = t.toLowerCase().startsWith('bearer ') ? t : `Bearer ${t}`;
  }
  const result = (await sendHttpJsonRpc(
    { name: 'test', transport: 'http', url, headers },
    'tools/list',
    {},
    1
  )) as { tools?: Array<{ name: string; description?: string; inputSchema?: Record<string, unknown> }> };

  return (result?.tools ?? []).map((t) => ({
    server: 'test',
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  }));
}

/**
 * Calls a specific MCP tool by server name and tool name.
 */
export async function callMcpTool(
  serverName: string,
  toolName: string,
  args: Record<string, unknown> = {},
  userId?: Types.ObjectId | string
): Promise<string> {
  const servers = await loadMcpServers(userId);
  const server = servers.find((s) => s.name === serverName);
  if (!server) {
    throw new Error(`MCP server "${serverName}" is not configured.`);
  }

  let result: { content?: Array<{ type?: string; text?: string }>; isError?: boolean };

  if (server.transport === 'http') {
    result = (await sendHttpJsonRpc(
      server,
      'tools/call',
      { name: toolName, arguments: args },
      1
    )) as typeof result;
  } else {
    result = (await sendStdioJsonRpc(
      server,
      [
        {
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: { name: 'pithra-harness', version: '1.0.0' },
          },
        },
        { method: 'notifications/initialized' },
        { id: 2, method: 'tools/call', params: { name: toolName, arguments: args } },
      ],
      2
    )) as typeof result;
  }

  if (Array.isArray(result?.content)) {
    const text = result.content
      .map((c) => c.text ?? JSON.stringify(c))
      .join('\n')
      .trim();
    return text || '(empty MCP tool response)';
  }

  return JSON.stringify(result ?? {});
}
