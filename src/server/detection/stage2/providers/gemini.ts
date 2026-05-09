import { LLMProviderError } from './errors';
import { isRecord, postJson, readNumber } from './http';
import { estimateTokenCostUsd, MODEL_PRICING } from './pricing';
import type { FetchLike } from './http';
import type { LLMProvider, LLMRequest, LLMResponse } from './types';

export const GEMINI_MODEL = 'gemini-2.5-flash';
export const GEMINI_TIMEOUT_MS = 5_000;
const PROVIDER_ID = 'gemini';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

export function createGeminiProvider(fetchImpl?: FetchLike): LLMProvider {
  return {
    id: PROVIDER_ID,
    model: GEMINI_MODEL,
    async call(req: LLMRequest, apiKey: string): Promise<LLMResponse> {
      const started = performance.now();
      const data = await postJson(
        PROVIDER_ID,
        `${GEMINI_URL}?key=${encodeURIComponent(apiKey)}`,
        {
          headers: {
            'Content-Type': 'application/json',
          },
          body: {
            contents: [{ parts: [{ text: req.prompt }] }],
            generationConfig: {
              maxOutputTokens: req.maxTokens,
              temperature: req.temperature,
              responseMimeType: 'application/json',
              ...(req.responseSchema ? { responseSchema: req.responseSchema } : {}),
              thinkingConfig: {
                thinkingBudget: req.thinkingBudget ?? 0,
              },
            },
          },
        },
        Math.min(req.timeoutMs, GEMINI_TIMEOUT_MS),
        fetchImpl,
      );
      const parsed = parseGeminiResponse(data);
      const latencyMs = performance.now() - started;

      return {
        ...parsed,
        costUsd: this.estimateCostUsd(parsed.promptTokens, parsed.completionTokens),
        latencyMs,
        model: GEMINI_MODEL,
      };
    },
    estimateCostUsd(promptTokens: number, completionTokens: number): number {
      return estimateTokenCostUsd(MODEL_PRICING.gemini25Flash, promptTokens, completionTokens);
    },
  };
}

export const gemini = createGeminiProvider();

function parseGeminiResponse(data: unknown): Omit<LLMResponse, 'costUsd' | 'latencyMs' | 'model'> {
  if (!isRecord(data)) {
    throw new LLMProviderError(PROVIDER_ID, 'Malformed Gemini response');
  }

  const candidates = Array.isArray(data.candidates) ? data.candidates : [];
  const first = candidates[0];
  const content = isRecord(first) && isRecord(first.content) ? first.content : undefined;
  const parts = content && Array.isArray(content.parts) ? content.parts : [];
  const text = parts
    .map((part) => (isRecord(part) && typeof part.text === 'string' ? part.text : ''))
    .join('');

  if (text.trim().length === 0) {
    throw new LLMProviderError(PROVIDER_ID, 'Gemini response did not contain text');
  }

  const usage = isRecord(data.usageMetadata) ? data.usageMetadata : {};

  return {
    text,
    promptTokens: readNumber(usage.promptTokenCount),
    completionTokens: readNumber(usage.candidatesTokenCount),
  };
}
