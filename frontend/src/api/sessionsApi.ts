import type {
  BackendSession,
  BackendSessionSummary,
  BackendTurn,
  ProviderId,
  SessionSummary,
  WorkingMemory,
} from '../types/pithra';
import { toProviderModel } from '../types/pithra';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export function toSessionSummary(session: BackendSessionSummary): SessionSummary {
  return {
    id: session._id,
    title: session.title || 'New Pithra Session',
    activeModel: toProviderModel(session.activeProvider, session.activeModel),
    updatedAt: session.updatedAt,
    metrics: session.metrics,
  };
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string; message?: string };
    return data.error || data.message || fallback;
  } catch {
    return fallback;
  }
}

export async function listSessions(signal?: AbortSignal): Promise<BackendSessionSummary[]> {
  const res = await fetch(`${API_BASE}/api/sessions`, { credentials: 'include', signal });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, `Failed to load sessions (${res.status})`));
  }
  const data = (await res.json()) as { sessions: BackendSessionSummary[] };
  return data.sessions ?? [];
}

export interface CreateSessionInput {
  title?: string;
  provider?: ProviderId;
  model?: string;
  goal?: string;
}

export async function createSession(input: CreateSessionInput = {}): Promise<BackendSession> {
  const res = await fetch(`${API_BASE}/api/sessions`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, `Failed to create session (${res.status})`));
  }
  const data = (await res.json()) as { session: BackendSession };
  return data.session;
}

export async function getSession(
  id: string,
  signal?: AbortSignal
): Promise<{ session: BackendSession; turns: BackendTurn[] }> {
  const res = await fetch(`${API_BASE}/api/sessions/${encodeURIComponent(id)}`, {
    credentials: 'include',
    signal,
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, `Failed to load session (${res.status})`));
  }
  return (await res.json()) as { session: BackendSession; turns: BackendTurn[] };
}

export interface UpdateSessionInput {
  workingMemory?: Partial<WorkingMemory>;
  activeProvider?: ProviderId;
  activeModel?: string;
  title?: string;
}

export async function updateSession(
  id: string,
  patch: UpdateSessionInput
): Promise<BackendSession> {
  const res = await fetch(`${API_BASE}/api/sessions/${encodeURIComponent(id)}/memory`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, `Failed to update session (${res.status})`));
  }
  const data = (await res.json()) as { session: BackendSession };
  return data.session;
}

export async function deleteSession(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, `Failed to delete session (${res.status})`));
  }
}
