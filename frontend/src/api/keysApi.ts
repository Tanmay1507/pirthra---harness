const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export interface AccountKeysStatus {
  hasGeminiKey: boolean;
  geminiKeyHint: string;
  hasOpenRouterKey: boolean;
  openrouterKeyHint: string;
}

export interface UserMcpServerSummary {
  id: string;
  name: string;
  url: string;
  hasAuthToken: boolean;
  authTokenHint: string;
  enabled: boolean;
}

async function readError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string; message?: string };
    return data.error || data.message || fallback;
  } catch {
    return fallback;
  }
}

export async function fetchAccountKeysStatus(): Promise<AccountKeysStatus> {
  const res = await fetch(`${API_BASE}/api/keys`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(await readError(res, `Failed to load saved keys (${res.status})`));
  }
  return (await res.json()) as AccountKeysStatus;
}

export async function saveAccountKeys(payload: {
  geminiKey?: string;
  openrouterKey?: string;
}): Promise<AccountKeysStatus> {
  const res = await fetch(`${API_BASE}/api/keys`, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readError(res, `Failed to save keys (${res.status})`));
  }
  return (await res.json()) as AccountKeysStatus;
}

export async function fetchUserMcpServers(): Promise<UserMcpServerSummary[]> {
  const res = await fetch(`${API_BASE}/api/tools/mcp/servers`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(await readError(res, `Failed to load MCP servers (${res.status})`));
  }
  const data = (await res.json()) as { servers: UserMcpServerSummary[] };
  return data.servers ?? [];
}

export class McpOAuthRequiredError extends Error {
  constructor(message = 'This MCP server requires OAuth authentication.') {
    super(message);
    this.name = 'McpOAuthRequiredError';
  }
}

export async function addUserMcpServer(payload: {
  name: string;
  url: string;
  authToken?: string;
}): Promise<{
  server: UserMcpServerSummary;
  discoveredTools: Array<{ name: string; description?: string }>;
}> {
  const res = await fetch(`${API_BASE}/api/tools/mcp/servers`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      message?: string;
      requiresOAuth?: boolean;
    };
    if (res.status === 401 && data.requiresOAuth) {
      throw new McpOAuthRequiredError(data.error || 'This MCP server requires OAuth authentication.');
    }
    throw new Error(data.error || data.message || `Failed to connect MCP server (${res.status})`);
  }
  return (await res.json()) as {
    server: UserMcpServerSummary;
    discoveredTools: Array<{ name: string; description?: string }>;
  };
}

export async function startMcpOAuth(payload: {
  name: string;
  url: string;
}): Promise<string> {
  const res = await fetch(`${API_BASE}/api/tools/mcp/oauth/start`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readError(res, `Failed to start MCP OAuth (${res.status})`));
  }
  const data = (await res.json()) as { authUrl: string };
  return data.authUrl;
}

export async function toggleUserMcpServer(id: string, enabled: boolean): Promise<void> {
  const res = await fetch(`${API_BASE}/api/tools/mcp/servers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  if (!res.ok) {
    throw new Error(await readError(res, `Failed to update MCP server (${res.status})`));
  }
}

export interface DiscoveredModelOption {
  id: `${'gemini' | 'openrouter'}:${string}`;
  provider: 'gemini' | 'openrouter';
  label: string;
  contextLength?: number;
  isFree?: boolean;
}

export async function fetchAvailableModels(keys?: {
  geminiKey?: string;
  openrouterKey?: string;
}): Promise<DiscoveredModelOption[]> {
  const headers: Record<string, string> = {};
  if (keys?.geminiKey?.trim()) headers['x-pithra-gemini-key'] = keys.geminiKey.trim();
  if (keys?.openrouterKey?.trim()) {
    headers['x-pithra-openrouter-key'] = keys.openrouterKey.trim();
  }

  const res = await fetch(`${API_BASE}/api/models`, {
    credentials: 'include',
    headers,
  });
  if (!res.ok) {
    throw new Error(await readError(res, `Failed to load models (${res.status})`));
  }
  const data = (await res.json()) as { models?: DiscoveredModelOption[] };
  return data.models ?? [];
}

export interface DiscoveredMcpTool {
  server: string;
  name: string;
  description?: string;
}

export async function fetchConnectedMcpTools(): Promise<DiscoveredMcpTool[]> {
  const res = await fetch(`${API_BASE}/api/tools`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(await readError(res, `Failed to load tools (${res.status})`));
  }
  const data = (await res.json()) as { mcpTools?: DiscoveredMcpTool[] };
  return data.mcpTools ?? [];
}

export async function deleteUserMcpServer(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/tools/mcp/servers/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(await readError(res, `Failed to remove MCP server (${res.status})`));
  }
}
