import { LLMProviderError } from './errors';
import { isRecord, postJson, readNumber } from './http';
import { estimateTokenCostUsd, MODEL_PRICING } from './pricing';
import type { FetchLike } from './http';
import type { LLMProvider, LLMRequest, LLMResponse } from './types';

export const ANTHROPIC_MODEL = 'claude-3-5-haiku-latest';
const PROVIDER_ID = 'anthropic';
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';

export function createAnthropicProvider(fetchImpl?: FetchLike): LLMProvider {
  return {
    id: PROVIDER_ID,
    model: ANTHROPIC_MODEL,
    async call(req: LLMRequest, apiKey: string): Promise<LLMResponse> {
      const started = performance.now();
      const data = await postJson(
        PROVIDER_ID,
        ANTHROPIC_URL,
        {
          headers: {
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'Content-Type': 'application/json',
          },
          body: {
            model: ANTHROPIC_MODEL,
            max_tokens: req.maxTokens,
            temperature: req.temperature,
            messages: [{ role: 'user', content: req.prompt }],
          },
        },
        req.timeoutMs,
        fetchImpl,
      );
      const parsed = parseAnthropicResponse(data);

      return {
        ...parsed,
        costUsd: this.estimateCostUsd(parsed.promptTokens, parsed.completionTokens),
        latencyMs: performance.now() - started,
        model: ANTHROPIC_MODEL,
      };
    },
    estimateCostUsd(promptTokens: number, completionTokens: number): number {
      return estimateTokenCostUsd(
        MODEL_PRICING.anthropicClaude35Haiku,
        promptTokens,
        completionTokens,
      );
    },
  };
}

export const anthropic = createAnthropicProvider();

function parseAnthropicResponse(
  data: unknown,
): Omit<LLMResponse, 'costUsd' | 'latencyMs' | 'model'> {
  if (!isRecord(data)) {
    throw new LLMProviderError(PROVIDER_ID, 'Malformed Anthropic response');
  }

  const content = Array.isArray(data.content) ? data.content : [];
  const text = content
    .map((item) => (isRecord(item) && typeof item.text === 'string' ? item.text : ''))
    .join('');

  if (text.trim().length === 0) {
    throw new LLMProviderError(PROVIDER_ID, 'Anthropic response did not contain text');
  }

  const usage = isRecord(data.usage) ? data.usage : {};

  return {
    text,
    promptTokens: readNumber(usage.input_tokens),
    completionTokens: readNumber(usage.output_tokens),
  };
}
