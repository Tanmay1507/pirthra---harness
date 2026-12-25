import type {
  FileEditProposal,
  NormalizedUsage,
  ProviderModel,
  TelemetryState,
  WorkingMemory,
  WorkspaceContext,
} from '../types/pithra';
import { splitProviderModel } from '../types/pithra';
import { getApiKeyForProvider } from './authStorage';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export interface StreamHandlers {
  onChunk: (text: string) => void;
  onStatus?: (step: string, detail: string) => void;
  onFileRequest?: (paths: string[]) => void;
  onFileEditProposals?: (edits: FileEditProposal[]) => void;
  onTelemetry: (telemetry: TelemetryState) => void;
  onMemoryUpdated?: (workingMemory: WorkingMemory, checkpointIndex: number) => void;
  onDone: (turnIndex?: number) => void;
  onError: (err: string) => void;
}

type BackendSSEPayload =
  | { type: 'status'; step: string; detail: string }
  | { type: 'token'; text: string }
  | { type: 'file_request'; paths: string[] }
  | { type: 'file_edit_proposals'; edits: FileEditProposal[] }
  | { type: 'usage'; usage: NormalizedUsage; cumulativeSavedPct: number }
  | { type: 'memory_updated'; workingMemory: WorkingMemory; checkpointIndex: number }
  | { type: 'done'; turnIndex: number }
  | { type: 'error'; message: string };

function dispatchSSEFrame(raw: string, handlers: StreamHandlers): boolean {
  const lines = raw.split(/\r?\n/);
  let eventType = '';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith('event:')) {
      eventType = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return false;

  let payload: BackendSSEPayload;
  try {
    payload = JSON.parse(dataLines.join('\n')) as BackendSSEPayload;
  } catch {
    return false;
  }

  const kind = eventType || payload.type;

  switch (kind) {
    case 'token':
      if (payload.type === 'token') {
        handlers.onChunk(payload.text ?? '');
      }
      return false;

    case 'status':
      if (payload.type === 'status') {
        handlers.onStatus?.(payload.step, payload.detail);
      }
      return false;

    case 'file_request':
      if (payload.type === 'file_request' && Array.isArray(payload.paths)) {
        handlers.onFileRequest?.(payload.paths);
      }
      return false;

    case 'file_edit_proposals':
      if (payload.type === 'file_edit_proposals' && Array.isArray(payload.edits)) {
        handlers.onFileEditProposals?.(payload.edits);
      }
      return false;

    case 'usage':
      if (payload.type === 'usage' && payload.usage) {
        const u = payload.usage;
        const cachedTokens = u.cachedTokens ?? 0;
        handlers.onTelemetry({
          promptTokens: u.promptTokens ?? 0,
          completionTokens: u.completionTokens ?? 0,
          cachedTokens,
          tokensSaved: u.savedTokens ?? 0,
          cacheHit: cachedTokens > 0,
          cumulativeSavedPct: payload.cumulativeSavedPct ?? 0,
        });
      }
      return false;

    case 'memory_updated':
      if (payload.type === 'memory_updated') {
        handlers.onMemoryUpdated?.(payload.workingMemory, payload.checkpointIndex);
      }
      return false;

    case 'done':
      handlers.onDone(payload.type === 'done' ? payload.turnIndex : undefined);
      return true;

    case 'error':
      handlers.onError(
        payload.type === 'error' ? payload.message || 'Stream error' : 'Stream error'
      );
      return true;

    default:
      return false;
  }
}

export async function streamMessage(
  sessionId: string,
  message: string,
  providerModel: ProviderModel,
  handlers: StreamHandlers,
  signal?: AbortSignal,
  workspace?: WorkspaceContext
): Promise<void> {
  const { provider, model } = splitProviderModel(providerModel);
  const apiKey = getApiKeyForProvider(provider);

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) {
    headers['x-pithra-api-key'] = apiKey;
  }

  const res = await fetch(`${API_BASE}/api/chat`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({
      sessionId,
      message,
      provider,
      model,
      ...(workspace ? { workspace } : {}),
    }),
    signal,
  });

  if (!res.ok || !res.body) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string; message?: string };
      errMsg = data.error || data.message || errMsg;
    } catch {
      // Keep status fallback
    }
    handlers.onError(errMsg);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let terminated = false;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() ?? '';

    for (const frame of frames) {
      if (dispatchSSEFrame(frame, handlers)) {
        terminated = true;
      }
    }
  }

  // Flush any trailing SSE frame not followed by a blank line
  buffer += decoder.decode();
  if (buffer.trim()) {
    if (dispatchSSEFrame(buffer, handlers)) {
      terminated = true;
    }
  }

  if (!terminated) {
    handlers.onDone();
  }
}
