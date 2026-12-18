import type { ArtifactRef, ProviderModel, TelemetryState } from '../types/pithra';

export interface StreamHandlers {
  onChunk: (text: string) => void;
  onTelemetry: (telemetry: TelemetryState) => void;
  onArtifact?: (artifact: ArtifactRef) => void;
  onDone: () => void;
  onError: (err: string) => void;
}

export async function streamMessage(
  sessionId: string,
  content: string,
  model: ProviderModel,
  handlers: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(`/api/sessions/${sessionId}/turns`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, model }),
    signal,
  });

  if (!res.ok || !res.body) {
    handlers.onError(`Request failed (${res.status})`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() || '';

    for (const raw of events) {
      const eventMatch = raw.match(/^event:\s*(.+)$/m);
      const dataMatch = raw.match(/^data:\s*(.+)$/m);
      if (!dataMatch) continue;

      const eventType = eventMatch?.[1]?.trim() || 'message';

      try {
        const payload = JSON.parse(dataMatch[1]);

        if (eventType === 'chunk') {
          handlers.onChunk(payload.text ?? '');
        } else if (eventType === 'telemetry') {
          handlers.onTelemetry(payload);
        } else if (eventType === 'artifact' && handlers.onArtifact) {
          handlers.onArtifact(payload);
        } else if (eventType === 'done') {
          handlers.onDone();
        } else if (eventType === 'error') {
          handlers.onError(payload.message || 'Stream error');
        }
      } catch {
        // Ignore malformed SSE frames
      }
    }
  }
}