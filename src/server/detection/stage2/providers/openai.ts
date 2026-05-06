import { postJson } from './http';
import { parseOpenAiCompatibleResponse } from './groq';
import { estimateTokenCostUsd, MODEL_PRICING } from './pricing';
import type { FetchLike } from './http';
import type { LLMProvider, LLMRequest, LLMResponse } from './types';

export const OPENAI_MODEL = 'gpt-4.1-mini';
const PROVIDER_ID = 'openai';
const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';

export function createOpenAiProvider(fetchImpl?: FetchLike): LLMProvider {
  return {
    id: PROVIDER_ID,
    model: OPENAI_MODEL,
    async call(req: LLMRequest, apiKey: string): Promise<LLMResponse> {
      const started = performance.now();
      const data = await postJson(
        PROVIDER_ID,
        OPENAI_URL,
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: {
            model: OPENAI_MODEL,
            messages: [{ role: 'user', content: req.prompt }],
            response_format: { type: 'json_object' },
            max_tokens: req.maxTokens,
            temperature: req.temperature,
          },
        },
        req.timeoutMs,
        fetchImpl,
      );
      const parsed = parseOpenAiCompatibleResponse(PROVIDER_ID, data);

      return {
        ...parsed,
        costUsd: this.estimateCostUsd(parsed.promptTokens, parsed.completionTokens),
        latencyMs: performance.now() - started,
        model: OPENAI_MODEL,
      };
    },
    estimateCostUsd(promptTokens: number, completionTokens: number): number {
      return estimateTokenCostUsd(MODEL_PRICING.openaiGpt41Mini, promptTokens, completionTokens);
    },
  };
}

export const openai = createOpenAiProvider();
