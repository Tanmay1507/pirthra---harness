import OpenAI from 'openai';
import {
  LLMPort,
  ProviderId,
  CanonicalPromptPayload,
  CanonicalTurn,
  WorkingMemory,
  NormalizedUsage,
} from '../../shared/types';
import { requireEnv } from '../../util/env';

export class OpenRouterAdapter implements LLMPort {
  public readonly providerId: ProviderId = 'openrouter';
  private client: OpenAI;
  private compactorModel: string;

  constructor(apiKeyOverride?: string) {
    const apiKey = apiKeyOverride?.trim();
    if (!apiKey) {
      throw new Error(
        'OpenRouter API key is missing. Connect your OpenRouter key in settings.'
      );
    }

    this.client = new OpenAI({
      apiKey,
      baseURL: 'https://openrouter.ai/api/v1',
      defaultHeaders: {
        'HTTP-Referer': requireEnv('FRONTEND_URL'),
        'X-Title': 'Pithra AI Harness',
      },
    });

    // Fast, inexpensive default if OpenRouter is ever used for Lane 2 compaction
    this.compactorModel = requireEnv('OPENROUTER_COMPACTOR_MODEL');
  }

  /**
   * Lane 1: Streams tokens from any OpenRouter model and normalizes usage + cache metrics.
   */
  public async streamChat(
    payload: CanonicalPromptPayload,
    onToken: (chunk: string) => void
  ): Promise<{ fullText: string; usage: NormalizedUsage }> {
    const messages = this.buildMessages(payload);

    const stream = await this.client.chat.completions.create({
      model: payload.model,
      messages,
      stream: true,
      // Requests token & prompt-cache counts in the final stream chunk
      stream_options: { include_usage: true },
    });

    let fullText = '';
    let promptTokens = 0;
    let cachedTokens = 0;
    let completionTokens = 0;

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content ?? '';
      if (delta) {
        fullText += delta;
        onToken(delta);
      }

      // OpenRouter emits a final usage chunk after the last content delta
      if (chunk.usage) {
        promptTokens = chunk.usage.prompt_tokens ?? 0;
        completionTokens = chunk.usage.completion_tokens ?? 0;
        cachedTokens = chunk.usage.prompt_tokens_details?.cached_tokens ?? 0;
      }
    }

    return {
      fullText,
      usage: {
        promptTokens,
        cachedTokens,
        completionTokens,
        // Baseline values; Stage 3 (telemetryMeter) enriches these with full session history
        naivePromptTokens: promptTokens,
        savedTokens: 0,
      },
    };
  }

  /**
   * Lane 2: Summarizes older turns into a frozen Checkpoint and updates WorkingMemory.
   */
  public async compactHistory(
    currentMemory: WorkingMemory,
    previousCheckpoint: string,
    turnsToCompact: CanonicalTurn[]
  ): Promise<{ updatedMemory: WorkingMemory; newCheckpointSummary: string }> {
    const formattedTurns = turnsToCompact
      .map((t) => `[Turn ${t.turnIndex} - ${t.role.toUpperCase()}]: ${t.content}`)
      .join('\n\n');

    const compactionPrompt = `
You are Pithra's background memory compactor. Merge the older conversation turns into the existing checkpoint summary and update the structured Working Memory.

Return ONLY valid JSON matching this exact structure:
{
  "newCheckpointSummary": "Dense factual summary under 350 words preserving all technical specs, file names, artifact IDs, and decisions.",
  "updatedMemory": {
    "goal": "Current overarching user goal",
    "decisions": ["Locked-in decision 1", "Locked-in decision 2"],
    "constraints": ["Technical or business constraint 1"],
    "activeEntities": [{ "name": "EntityName", "summary": "Key details" }]
  }
}

CURRENT WORKING MEMORY:
${JSON.stringify(currentMemory, null, 2)}

PREVIOUS CHECKPOINT SUMMARY:
${previousCheckpoint || '(None yet)'}

TURNS TO COMPACT:
${formattedTurns}
`.trim();

    const response = await this.client.chat.completions.create({
      model: this.compactorModel,
      messages: [{ role: 'user', content: compactionPrompt }],
      response_format: { type: 'json_object' },
      temperature: 0.1,
      // Cap output tokens so OpenRouter does not reserve the model's full default (e.g. 65536) against credits
      max_tokens: 2048,
    });

    const rawJson = response.choices[0]?.message?.content;
    if (!rawJson) {
      throw new Error('OpenRouter compactor returned an empty response.');
    }

    const parsed = JSON.parse(rawJson) as {
      updatedMemory: WorkingMemory;
      newCheckpointSummary: string;
    };

    return {
      updatedMemory: {
        goal: parsed.updatedMemory?.goal ?? currentMemory.goal,
        decisions: parsed.updatedMemory?.decisions ?? currentMemory.decisions,
        constraints: parsed.updatedMemory?.constraints ?? currentMemory.constraints,
        activeEntities: parsed.updatedMemory?.activeEntities ?? currentMemory.activeEntities,
      },
      newCheckpointSummary: parsed.newCheckpointSummary,
    };
  }

  /**
   * Translates CanonicalPromptPayload into OpenAI-compatible ChatCompletionMessageParam[]:
   * - Message 0 (system): Block 1 (System Rules + Frozen Checkpoint) -> stays static for prefix caching
   * - Message 1+ (user/assistant): Block 2 (WorkingMemory) prepended to the first tail turn,
   *   followed by append-only uncompacted turns.
   */
  private buildMessages(
    payload: CanonicalPromptPayload
  ): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];

    // 1. Block 1: Static System + Checkpoint Prefix (never changes between compactions)
    const systemSections: string[] = [payload.systemRules.trim()];
    if (payload.checkpointSummary.trim()) {
      systemSections.push(
        `=== FROZEN CONVERSATION CHECKPOINT ===\n${payload.checkpointSummary.trim()}`
      );
    }

    messages.push({
      role: 'system',
      content: systemSections.join('\n\n'),
    });

    // 2. Block 2: Semi-Static Working Memory attached ahead of Block 3 (Uncompacted Tail)
    const memoryBlock = [
      '=== ACTIVE WORKING MEMORY ===',
      JSON.stringify(payload.workingMemory, null, 2),
      '=== RECENT CONVERSATION ===',
    ].join('\n');

    if (payload.tailTurns.length === 0) {
      messages.push({ role: 'user', content: memoryBlock });
      return messages;
    }

    payload.tailTurns.forEach((turn, idx) => {
      const content = idx === 0 ? `${memoryBlock}\n\n${turn.content}` : turn.content;

      if (turn.role === 'assistant') {
        messages.push({ role: 'assistant', content });
      } else {
        messages.push({ role: 'user', content });
      }
    });

    return messages;
  }
}