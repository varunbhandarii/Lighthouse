export interface ModelPricing {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
}

export const MODEL_PRICING = {
  gemini25Flash: {
    inputPerMillionUsd: 0.3,
    outputPerMillionUsd: 2.5,
  },
  groqLlama33Versatile: {
    inputPerMillionUsd: 0.59,
    outputPerMillionUsd: 0.79,
  },
  openaiGpt41Mini: {
    inputPerMillionUsd: 0.4,
    outputPerMillionUsd: 1.6,
  },
  anthropicClaude35Haiku: {
    inputPerMillionUsd: 0.8,
    outputPerMillionUsd: 4,
  },
} as const satisfies Record<string, ModelPricing>;

export function estimateTokenCostUsd(
  pricing: ModelPricing,
  promptTokens: number,
  completionTokens: number,
): number {
  return (
    (promptTokens * pricing.inputPerMillionUsd) / 1_000_000 +
    (completionTokens * pricing.outputPerMillionUsd) / 1_000_000
  );
}
