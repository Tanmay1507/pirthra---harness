export type ProviderModel =
  | 'gemini:gemini-3.5-flash-lite'
  | 'gemini:gemini-2.5-pro'
  | 'openrouter:anthropic/claude-3.5-sonnet'
  | 'openrouter:openai/gpt-4o-mini';

export interface ArtifactRef {
  id: string;
  label: string;
  tokenCount: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  modelUsed?: string;
  artifacts?: ArtifactRef[];
  createdAt: string;
}

export interface TelemetryState {
  promptTokens: number;
  completionTokens: number;
  tokensSaved: number;
  cacheHit: boolean;
}

export interface SessionSummary {
  id: string;
  title: string;
  activeModel: ProviderModel;
  updatedAt: string;
}