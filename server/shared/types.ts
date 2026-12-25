export type ProviderId = 'gemini' | 'openrouter';
export type TurnRole = 'user' | 'assistant' | 'system';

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
  updatedAt: Date | string;
}

export interface SessionMetrics {
  rawConversationTokens: number;
  actualSentTokens: number;
  cachedInputTokens: number;
  estimatedUsdSaved: number;
}

export interface CanonicalTurn {
  turnIndex: number;
  role: TurnRole;
  content: string;
  provider?: ProviderId;
  model?: string;
  tokenCount: number;
  artifactRefs?: string[];
  isCompacted: boolean;
}

export interface CanonicalPromptPayload {
  model: string;
  systemRules: string;
  checkpointSummary: string;
  workingMemory: WorkingMemory;
  tailTurns: CanonicalTurn[];
}

export interface NormalizedUsage {
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
  naivePromptTokens: number;
  savedTokens: number;
}

export interface LLMPort {
  readonly providerId: ProviderId;

  streamChat(
    payload: CanonicalPromptPayload,
    onToken: (chunk: string) => void
  ): Promise<{ fullText: string; usage: NormalizedUsage }>;

  compactHistory(
    currentMemory: WorkingMemory,
    previousCheckpoint: string,
    turnsToCompact: CanonicalTurn[]
  ): Promise<{ updatedMemory: WorkingMemory; newCheckpointSummary: string }>;
}

export interface WorkspaceContext {
  folderName: string;
  fileTree: string[];
}

export interface FileEditProposal {
  id: string;
  path: string;
  action: 'write' | 'patch';
  content: string;
  target?: string;
}

export type HarnessSSEEvent =
  | { type: 'status'; step: string; detail: string }
  | { type: 'token'; text: string }
  | { type: 'file_request'; paths: string[] }
  | { type: 'file_edit_proposals'; edits: FileEditProposal[] }
  | { type: 'usage'; usage: NormalizedUsage; cumulativeSavedPct: number }
  | { type: 'memory_updated'; workingMemory: WorkingMemory; checkpointIndex: number }
  | { type: 'done'; turnIndex: number }
  | { type: 'error'; message: string };