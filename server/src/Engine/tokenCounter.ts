import {getEncoding} from 'js-tiktoken';
import {CanonicalTurn, NormalizedUsage} from '../../shared/types'
// Initialize tokenizer once at startup (pure JS, no .free() needed)
const encoder = getEncoding ('o200k_base');

export interface ModelRates{
    inputPerMillion:number;
    cachedInputPerMillion:number;
    outputPerMillion: number;

}

const MODEL_PRICING :Record<string,ModelRates>={
    'gemini-3.5-flash-lite': {
    inputPerMillion: 0.15,
    cachedInputPerMillion: 0.0375,
    outputPerMillion: 0.60,
  },
  'gemini-3.5-pro': {
    inputPerMillion: 1.25,
    cachedInputPerMillion: 0.3125,
    outputPerMillion: 10.00,
  },

  // Popular OpenRouter models
  'anthropic/claude-sonnet-4': {
    inputPerMillion: 3.00,
    cachedInputPerMillion: 0.30,
    outputPerMillion: 15.00,
  },
  'openai/gpt-4o': {
    inputPerMillion: 2.50,
    cachedInputPerMillion: 1.25,
    outputPerMillion: 10.00,
  },
  'deepseek/deepseek-chat': {
    inputPerMillion: 0.27,
    cachedInputPerMillion: 0.07,
    outputPerMillion: 1.10,
  },

};
// Safe default if the user picks a new model on OpenRouter not listed above
const DEFAULT_RATES: ModelRates={
    inputPerMillion:1.00,
    cachedInputPerMillion:0.25,
    outputPerMillion:4.00,
};

/**
 * Counts tokens in any plain text string.
 */
export function countTokens(text:string):number{
    if (!text ) return 0;
    return encoder.encode(text).length;
}
/**
 * Sums total tokens across an array of canonical turns (including a small per-turn role overhead).
 */

export function countTurnsTokens(turns:CanonicalTurn[]):number{
    const MESSAGE_OVERHEAD = 4;
    return turns.reduce((total, turn)=>{
        const tokens= turn.tokenCount > 0 ? turn.tokenCount : countTokens(turn.content);
        return total+ tokens+ MESSAGE_OVERHEAD
    },0)
}
/**
 * Calculates how much money (in USD) Pithra saved on a single turn by combining:
 * 1. Context compaction & artifact offloading (naivePromptTokens vs. promptTokens)
 * 2. Provider prompt caching (cachedTokens billed at reduced cachedInputPerMillion rate)
 */

export function calculateSavedUsd(model: string, usage:NormalizedUsage):number{
    const rates = MODEL_PRICING[model]?? DEFAULT_RATES;
    // 1. What a standard chat app would have paid (full uncompacted history, zero cache hits)
  const naiveInputCost = (usage.naivePromptTokens / 1_000_000) * rates.inputPerMillion;

  // 2. What Pithra actually paid (uncached prompt tokens + discounted cached tokens)
  const uncachedPromptTokens = Math.max(0, usage.promptTokens - usage.cachedTokens);
  const actualInputCost =
    (uncachedPromptTokens / 1_000_000) * rates.inputPerMillion +
    (usage.cachedTokens / 1_000_000) * rates.cachedInputPerMillion;

  const savedUsd = Math.max(0, naiveInputCost - actualInputCost);

  // Round to 6 decimal places for clean database storage
  return Number(savedUsd.toFixed(6));
}