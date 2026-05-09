import { LLMProviderError } from './errors';
import { isRecord, postJson, readNumber } from './http';
import { estimateTokenCostUsd, MODEL_PRICING } from './pricing';
import type { FetchLike } from './http';
import type { LLMProvider, LLMRequest, LLMResponse } from './types';

export const GROQ_MODEL = 'llama-3.3-70b-versatile';
export const GROQ_TIMEOUT_MS = 3_000;
const PROVIDER_ID = 'groq';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

export function createGroqProvider(fetchImpl?: FetchLike): LLMProvider {
  return {
    id: PROVIDER_ID,
    model: GROQ_MODEL,
    async call(req: LLMRequest, apiKey: string): Promise<LLMResponse> {
      const started = performance.now();
      const data = await postJson(
        PROVIDER_ID,
        GROQ_URL,
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: {
            model: GROQ_MODEL,
            messages: [{ role: 'user', content: req.prompt }],
            response_format: { type: 'json_object' },
            max_tokens: req.maxTokens,
            temperature: req.temperature,
          },
        },
        Math.min(req.timeoutMs, GROQ_TIMEOUT_MS),
        fetchImpl,
      );
      const parsed = parseOpenAiCompatibleResponse(PROVIDER_ID, data);
      const latencyMs = performance.now() - started;

      return {
        ...parsed,
        costUsd: this.estimateCostUsd(parsed.promptTokens, parsed.completionTokens),
        latencyMs,
        model: GROQ_MODEL,
      };
    },
    estimateCostUsd(promptTokens: number, completionTokens: number): number {
      return estimateTokenCostUsd(
        MODEL_PRICING.groqLlama33Versatile,
        promptTokens,
        completionTokens,
      );
    },
  };
}

export const groq = createGroqProvider();

export function parseOpenAiCompatibleResponse(
  providerId: string,
  data: unknown,
): Omit<LLMResponse, 'costUsd' | 'latencyMs' | 'model'> {
  if (!isRecord(data)) {
    throw new LLMProviderError(providerId, 'Malformed chat-completion response');
  }

  const choices = Array.isArray(data.choices) ? data.choices : [];
  const first = choices[0];
  const message = isRecord(first) && isRecord(first.message) ? first.message : undefined;
  const text = typeof message?.content === 'string' ? message.content : '';

  if (text.trim().length === 0) {
    throw new LLMProviderError(providerId, 'Chat-completion response did not contain text');
  }

  const usage = isRecord(data.usage) ? data.usage : {};

  return {
    text,
    promptTokens: readNumber(usage.prompt_tokens),
    completionTokens: readNumber(usage.completion_tokens),
  };
}
