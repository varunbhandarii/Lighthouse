import type { LLMProvider } from '../providers';

export const APPROX_CHARS_PER_TOKEN = 4;
export const DEFAULT_SCHEMA_COMPLETION_TOKENS = 200;

export interface Stage2CostEstimate {
  promptTokens: number;
  completionTokens: number;
  estimatedCostUsd: number;
}

export function estimateStage2CostUsd(
  provider: LLMProvider,
  prompt: string,
  completionTokens = DEFAULT_SCHEMA_COMPLETION_TOKENS,
): Stage2CostEstimate {
  if (!Number.isFinite(completionTokens) || completionTokens < 0) {
    throw new RangeError('completionTokens must be non-negative');
  }

  const promptTokens = estimatePromptTokens(prompt);
  return {
    promptTokens,
    completionTokens,
    estimatedCostUsd: provider.estimateCostUsd(promptTokens, completionTokens),
  };
}

export function estimatePromptTokens(prompt: string): number {
  return Math.max(1, Math.ceil(prompt.length / APPROX_CHARS_PER_TOKEN));
}

export function estimateErrorRatio(estimatedUsd: number, actualUsd: number): number {
  if (
    !Number.isFinite(estimatedUsd) ||
    !Number.isFinite(actualUsd) ||
    estimatedUsd < 0 ||
    actualUsd < 0
  ) {
    throw new RangeError('costs must be non-negative finite numbers');
  }

  if (actualUsd === 0) {
    return estimatedUsd === 0 ? 0 : Number.POSITIVE_INFINITY;
  }

  return Math.abs(estimatedUsd - actualUsd) / actualUsd;
}
