import { describe, expect, it } from 'vitest';

import {
  LLMProviderError,
  GEMINI_TIMEOUT_MS,
  GROQ_TIMEOUT_MS,
  createAnthropicProvider,
  createGeminiProvider,
  createGroqProvider,
  createOpenAiProvider,
  providers,
  select,
} from '../../src/server/detection/stage2/providers';
import type { LLMProvider, LLMRequest } from '../../src/server/detection/stage2/providers';

const REQUEST: LLMRequest = {
  prompt: 'Return {"p_ai":0.5}',
  maxTokens: 128,
  temperature: 0,
  timeoutMs: 1_000,
};

describe('stage2 provider interface', () => {
  it('accepts a fake provider implementation for tests', async () => {
    const fake: LLMProvider = {
      id: 'fake',
      async call() {
        return {
          text: '{"p_ai":0.5}',
          promptTokens: 10,
          completionTokens: 5,
          costUsd: this.estimateCostUsd(10, 5),
          latencyMs: 1,
          model: 'fake-model',
        };
      },
      estimateCostUsd(promptTokens, completionTokens) {
        return promptTokens * 0.001 + completionTokens * 0.002;
      },
    };

    await expect(fake.call(REQUEST, 'test-key')).resolves.toMatchObject({
      text: '{"p_ai":0.5}',
      costUsd: 0.02,
    });
  });

  it('selects provider pairs from the registry', () => {
    expect(Object.keys(providers)).toEqual(['gemini', 'groq', 'openai', 'anthropic']);
    expect(select('gemini').primary.id).toBe('gemini');
    expect(select('gemini').fallback.id).toBe('groq');
    expect(select('openai', 'anthropic').fallback.id).toBe('anthropic');
  });

  it('keeps provider timeouts tight for primary and fallback calls', () => {
    expect(GEMINI_TIMEOUT_MS).toBe(5_000);
    expect(GROQ_TIMEOUT_MS).toBe(3_000);
  });
});

describe('gemini provider', () => {
  it('passes an optional response schema to native JSON mode', async () => {
    let requestBody: unknown;
    const responseSchema = {
      type: 'OBJECT',
      properties: { p_ai: { type: 'NUMBER' } },
      required: ['p_ai'],
    };
    const provider = createGeminiProvider(async (_url, init) => {
      requestBody = JSON.parse(String(init?.body));
      return jsonResponse({
        candidates: [{ content: { parts: [{ text: '{"p_ai":0.8}' }] } }],
        usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200 },
      });
    });

    await provider.call({ ...REQUEST, responseSchema }, 'gemini-key');

    expect(requestBody).toMatchObject({
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema,
        thinkingConfig: {
          thinkingBudget: 0,
        },
      },
    });
  });

  it('parses generateContent responses and computes cost', async () => {
    const provider = createGeminiProvider(async () =>
      jsonResponse({
        candidates: [{ content: { parts: [{ text: '{"p_ai":0.8}' }] } }],
        usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200 },
      }),
    );

    const response = await provider.call(REQUEST, 'gemini-key');

    expect(response).toMatchObject({
      text: '{"p_ai":0.8}',
      promptTokens: 1000,
      completionTokens: 200,
      model: 'gemini-2.5-flash',
    });
    expect(response.costUsd).toBeCloseTo(0.0008);
  });

  it('throws typed errors for non-2xx responses', async () => {
    const provider = createGeminiProvider(async () => new Response('nope', { status: 429 }));

    await expect(provider.call(REQUEST, 'gemini-key')).rejects.toMatchObject({
      providerId: 'gemini',
      status: 429,
      bodyExcerpt: 'nope',
    } satisfies Partial<LLMProviderError>);
  });
});

describe('openai-compatible providers', () => {
  it('parses Groq chat completions', async () => {
    const provider = createGroqProvider(async () =>
      jsonResponse({
        choices: [{ message: { content: '{"p_ai":0.2}' } }],
        usage: { prompt_tokens: 1000, completion_tokens: 200 },
      }),
    );

    await expect(provider.call(REQUEST, 'groq-key')).resolves.toMatchObject({
      text: '{"p_ai":0.2}',
      costUsd: 0.000748,
      model: 'llama-3.3-70b-versatile',
    });
  });

  it('parses OpenAI chat completions', async () => {
    const provider = createOpenAiProvider(async () =>
      jsonResponse({
        choices: [{ message: { content: '{"p_ai":0.3}' } }],
        usage: { prompt_tokens: 1000, completion_tokens: 200 },
      }),
    );

    await expect(provider.call(REQUEST, 'openai-key')).resolves.toMatchObject({
      text: '{"p_ai":0.3}',
      costUsd: 0.00072,
      model: 'gpt-4.1-mini',
    });
  });
});

describe('anthropic provider', () => {
  it('parses messages responses', async () => {
    const provider = createAnthropicProvider(async () =>
      jsonResponse({
        content: [{ type: 'text', text: '{"p_ai":0.4}' }],
        usage: { input_tokens: 1000, output_tokens: 200 },
      }),
    );

    await expect(provider.call(REQUEST, 'anthropic-key')).resolves.toMatchObject({
      text: '{"p_ai":0.4}',
      costUsd: 0.0016,
      model: 'claude-3-5-haiku-latest',
    });
  });
});

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}
