import { GoogleGenAI, Type, Content } from '@google/genai';
import {
  LLMPort,
  ProviderId,
  CanonicalPromptPayload,
  CanonicalTurn,
  WorkingMemory,
  NormalizedUsage,
} from '../../shared/types';

export class GeminiAdapter implements LLMPort {
  public readonly providerId: ProviderId = 'gemini';
  private ai: GoogleGenAI;
  private compactorModel: string;

  constructor(apiKeyOverride?: string) {
    const apiKey = apiKeyOverride?.trim() || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error(
        'Gemini API key is missing. Connect a key in settings or set GEMINI_API_KEY.'
      );
    }

    this.ai = new GoogleGenAI({ apiKey });
    this.compactorModel = process.env.COMPACTOR_MODEL || 'gemini-3.5-flash-lite';
  }

  /**
   * Lane 1: Streams real-time tokens from Gemini and normalizes token/cache metrics.
   */
  public async streamChat(
    payload: CanonicalPromptPayload,
    onToken: (chunk: string) => void
  ): Promise<{ fullText: string; usage: NormalizedUsage }> {
    const systemInstruction = this.buildSystemInstruction(payload);
    const contents = this.buildContents(payload);

    const stream = await this.ai.models.generateContentStream({
      model: payload.model,
      contents,
      config: {
        systemInstruction,
      },
    });

    let fullText = '';
    let promptTokens = 0;
    let cachedTokens = 0;
    let completionTokens = 0;

    for await (const chunk of stream) {
      const text = chunk.text ?? '';
      if (text) {
        fullText += text;
        onToken(text);
      }

      // The final chunk carries Gemini's usageMetadata envelope
      if (chunk.usageMetadata) {
        promptTokens = chunk.usageMetadata.promptTokenCount ?? 0;
        cachedTokens = chunk.usageMetadata.cachedContentTokenCount ?? 0;

        // On Gemini reasoning models, thoughtsTokenCount is billed alongside candidatesTokenCount
        const candidateTokens = chunk.usageMetadata.candidatesTokenCount ?? 0;
        const thoughtTokens = chunk.usageMetadata.thoughtsTokenCount ?? 0;
        completionTokens = candidateTokens + thoughtTokens;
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
   * Lane 2: Summarizes older turns into a frozen Checkpoint and updates WorkingMemory
   * using Gemini's native JSON Schema structured output.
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

Rules:
- Keep "newCheckpointSummary" dense, factual, and under 350 words. Preserve all technical specs, file names, artifact IDs, and decisions.
- Update "updatedMemory" by keeping active goals, locked-in decisions, constraints, and key entities accurate. Remove obsolete items.

CURRENT WORKING MEMORY:
${JSON.stringify(currentMemory, null, 2)}

PREVIOUS CHECKPOINT SUMMARY:
${previousCheckpoint || '(None yet)'}

TURNS TO COMPACT:
${formattedTurns}
`.trim();

    const response = await this.ai.models.generateContent({
      model: this.compactorModel,
      contents: compactionPrompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            newCheckpointSummary: {
              type: Type.STRING,
              description: 'Dense factual summary combining the previous checkpoint and newly compacted turns.',
            },
            updatedMemory: {
              type: Type.OBJECT,
              properties: {
                goal: { type: Type.STRING },
                decisions: { type: Type.ARRAY, items: { type: Type.STRING } },
                constraints: { type: Type.ARRAY, items: { type: Type.STRING } },
                activeEntities: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      summary: { type: Type.STRING },
                    },
                    required: ['name', 'summary'],
                  },
                },
              },
              required: ['goal', 'decisions', 'constraints', 'activeEntities'],
            },
          },
          required: ['newCheckpointSummary', 'updatedMemory'],
        },
      },
    });

    const rawJson = response.text;
    if (!rawJson) {
      throw new Error('Gemini compactor returned an empty response.');
    }

    const parsed = JSON.parse(rawJson) as {
      updatedMemory: WorkingMemory;
      newCheckpointSummary: string;
    };

    return {
      updatedMemory: parsed.updatedMemory,
      newCheckpointSummary: parsed.newCheckpointSummary,
    };
  }

  /**
   * Builds Block 1 (Static Prefix).
   * Keeping WorkingMemory out of systemInstruction ensures this block stays byte-identical
   * between checkpoints so Gemini's implicit prompt cache hits automatically.
   */
  private buildSystemInstruction(payload: CanonicalPromptPayload): string {
    const sections: string[] = [payload.systemRules.trim()];

    if (payload.checkpointSummary.trim()) {
      sections.push(`=== FROZEN CONVERSATION CHECKPOINT ===\n${payload.checkpointSummary.trim()}`);
    }

    return sections.join('\n\n');
  }

  /**
   * Translates CanonicalTurn[] + WorkingMemory into Gemini's Content[] array:
   * - Maps 'assistant' -> 'model' and 'user'/'system' -> 'user'
   * - Injects Block 2 (WorkingMemory) right before the uncompacted tail turns
   * - Merges adjacent same-role turns so Gemini never rejects consecutive 'user' turns
   */
  private buildContents(payload: CanonicalPromptPayload): Content[] {
    const contents: Content[] = [];

    const memoryBlock = [
      '=== ACTIVE WORKING MEMORY ===',
      JSON.stringify(payload.workingMemory, null, 2),
      '=== RECENT CONVERSATION ===',
    ].join('\n');

    const rawMessages: Array<{ role: 'user' | 'model'; text: string }> = payload.tailTurns.map(
      (turn, idx) => {
        const mappedRole: 'user' | 'model' = turn.role === 'assistant' ? 'model' : 'user';
        // Attach WorkingMemory to the top of the first tail turn so it stays out of the static cache prefix
        const text = idx === 0 ? `${memoryBlock}\n\n${turn.content}` : turn.content;
        return { role: mappedRole, text };
      }
    );

    // Fallback in case tailTurns is empty
    if (rawMessages.length === 0) {
      return [{ role: 'user', parts: [{ text: memoryBlock }] }];
    }

    // Gemini requires alternating user/model turns; merge consecutive turns with the same role
    for (const msg of rawMessages) {
      const last = contents[contents.length - 1];
      if (last && last.role === msg.role && last.parts) {
        last.parts.push({ text: msg.text });
      } else {
        contents.push({
          role: msg.role,
          parts: [{ text: msg.text }],
        });
      }
    }

    return contents;
  }
}