export type ProviderId = 'gemini' | 'openrouter';

/**
 * Composite identifier used in the UI dropdown: "<provider>:<model>".
 * Split on the first ':' when calling backend APIs (safe for OpenRouter tags like ":free").
 */
export type ProviderModel = `${ProviderId}:${string}`;

export interface ParsedProviderModel {
  provider: ProviderId;
  model: string;
}

export function splitProviderModel(value: ProviderModel): ParsedProviderModel {
  const sep = value.indexOf(':');
  if (sep === -1) {
    return { provider: 'gemini', model: value };
  }
  const rawProvider = value.slice(0, sep);
  const provider: ProviderId = rawProvider === 'openrouter' ? 'openrouter' : 'gemini';
  const model = value.slice(sep + 1);
  return { provider, model };
}

export function toProviderModel(provider: ProviderId, model: string): ProviderModel {
  return `${provider}:${model}`;
}

export interface ActiveEntity {
  name: string;
  summary: string;
}

export interface WorkingMemory {
  goal: string;
  decisions: string[];
  constraints: string[];
  activeEntities: ActiveEntity[];
}

export interface Checkpoint {
  summary: string;
  compactedUpToTurnIndex: number;
  updatedAt: string;
}

export interface SessionMetrics {
  rawConversationTokens: number;
  actualSentTokens: number;
  cachedInputTokens: number;
  estimatedUsdSaved: number;
}

export interface BackendSessionSummary {
  _id: string;
  title: string;
  activeProvider: ProviderId;
  activeModel: string;
  metrics: SessionMetrics;
  createdAt: string;
  updatedAt: string;
}

export interface BackendSession extends BackendSessionSummary {
  workingMemory: WorkingMemory;
  latestCheckpoint: Checkpoint;
}

export interface BackendTurn {
  _id: string;
  sessionId: string;
  turnIndex: number;
  role: 'user' | 'assistant' | 'system';
  content: string;
  provider?: ProviderId;
  model?: string;
  artifactIds?: string[];
  tokenCount: number;
  isCompacted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NormalizedUsage {
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
  naivePromptTokens: number;
  savedTokens: number;
}

export interface ArtifactRef {
  id: string;
  label: string;
  tokenCount?: number;
}

export interface FileEditProposal {
  id: string;
  path: string;
  action: 'write' | 'patch';
  content: string;
  target?: string;
}

export interface ChatFileEdit extends FileEditProposal {
  status: 'pending' | 'applied' | 'rejected' | 'error';
  error?: string;
}

export interface ChatMessage {
  id: string;
  turnIndex?: number;
  role: 'user' | 'assistant';
  content: string;
  modelUsed?: string;
  artifacts?: ArtifactRef[];
  fileEdits?: ChatFileEdit[];
  statusNote?: string;
  createdAt: string;
}

export interface TelemetryState {
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  tokensSaved: number;
  cacheHit: boolean;
  cumulativeSavedPct: number;
}

export interface SessionSummary {
  id: string;
  title: string;
  activeModel: ProviderModel;
  updatedAt: string;
  metrics?: SessionMetrics;
}

export interface WorkspaceContext {
  folderName: string;
  fileTree: string[];
}
