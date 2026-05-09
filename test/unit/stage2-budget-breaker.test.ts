import { describe, expect, it } from 'vitest';

import {
  BUDGET_TTL_SECONDS,
  settleBudget,
  todayUtc,
  tryReserveBudget,
} from '../../src/server/detection/stage2/budget';
import {
  CircuitBreakerOpenError,
  DEFAULT_BREAKER_OPTIONS,
  callWithBreaker,
  getBreakerState,
} from '../../src/server/detection/stage2/breaker';
import {
  estimateErrorRatio,
  estimatePromptTokens,
  estimateStage2CostUsd,
} from '../../src/server/detection/stage2/cost/estimate';
import { callWithFailover } from '../../src/server/detection/stage2/failover';
import { keys } from '../../src/server/storage/keys';
import { LLMProviderError } from '../../src/server/detection/stage2/providers';
import type { LLMProvider, LLMRequest } from '../../src/server/detection/stage2/providers';

describe('stage2 budget guard', () => {
  it('reserves until the daily budget is exhausted, then resumes on UTC rollover', async () => {
    const redis = createRedis();
    const may6 = new Date('2026-05-06T12:00:00.000Z');
    const may7 = new Date('2026-05-07T00:00:00.000Z');

    for (let i = 0; i < 20; i += 1) {
      await expect(
        tryReserveBudget(redis, 'LighthouseLab', 0.01, 0.2, may6),
      ).resolves.toMatchObject({
        ok: true,
      });
    }

    await expect(tryReserveBudget(redis, 'LighthouseLab', 0.01, 0.2, may6)).resolves.toMatchObject({
      ok: false,
      spentUsd: 0.2,
      reservedUsd: 0,
    });
    expect(redis.counters.get(keys.budget('LighthouseLab', '20260506'))).toBe(200_000);
    expect(redis.expires.get(keys.budget('LighthouseLab', '20260506'))).toBe(BUDGET_TTL_SECONDS);

    await expect(tryReserveBudget(redis, 'LighthouseLab', 0.01, 0.2, may7)).resolves.toMatchObject({
      ok: true,
      spentUsd: 0.01,
    });
  });

  it('settles actual spend against a previous reservation', async () => {
    const redis = createRedis();
    const now = new Date('2026-05-06T12:00:00.000Z');

    const reservation = await tryReserveBudget(redis, 'LighthouseLab', 0.02, 0.1, now);
    await settleBudget(redis, 'LighthouseLab', reservation.reservedUsd, 0.013, now);

    expect(redis.counters.get(keys.budget('LighthouseLab', '20260506'))).toBe(13_000);
  });

  it('formats UTC budget days', () => {
    expect(todayUtc(new Date('2026-05-06T23:59:59.000Z'))).toBe('20260506');
  });
});

describe('stage2 cost estimation', () => {
  it('estimates prompt tokens and provider cost', () => {
    const provider = fakeProvider('gemini', 0.000001, 0.000002);
    const estimate = estimateStage2CostUsd(provider, 'a'.repeat(100), 20);

    expect(estimate).toEqual({
      promptTokens: 25,
      completionTokens: 20,
      estimatedCostUsd: 0.000065,
    });
    expect(estimatePromptTokens('abc')).toBe(1);
  });

  it('computes estimate error ratios for sample validation', () => {
    expect(estimateErrorRatio(1.2, 1)).toBeCloseTo(0.2);
    expect(estimateErrorRatio(0, 0)).toBe(0);
  });
});

describe('stage2 circuit breaker', () => {
  it('uses tuned defaults for a short demo-day cooldown', () => {
    expect(DEFAULT_BREAKER_OPTIONS).toEqual({
      failureThreshold: 8,
      cooldownMs: 5 * 60 * 1000,
    });
  });

  it('opens after repeated failures and short-circuits until cooldown', async () => {
    const redis = createRedis();
    let calls = 0;
    const fail = async () => {
      calls += 1;
      throw new Error('provider down');
    };

    for (let i = 0; i < 5; i += 1) {
      await expect(
        callWithBreaker(redis, 'gemini', fail, {
          failureThreshold: 5,
          cooldownMs: 1_000,
          nowMs: i,
        }),
      ).rejects.toThrow('provider down');
    }

    await expect(
      callWithBreaker(redis, 'gemini', fail, {
        failureThreshold: 5,
        cooldownMs: 1_000,
        nowMs: 10,
      }),
    ).rejects.toBeInstanceOf(CircuitBreakerOpenError);
    expect(calls).toBe(5);
    await expect(
      getBreakerState(redis, 'gemini', { cooldownMs: 1_000, nowMs: 10 }),
    ).resolves.toMatchObject({
      state: 'OPEN',
      failures: 5,
    });
  });

  it('allows a half-open trial after cooldown and closes on success', async () => {
    const redis = createRedis();
    for (let i = 0; i < 2; i += 1) {
      await expect(
        callWithBreaker(
          redis,
          'groq',
          async () => {
            throw new Error('down');
          },
          { failureThreshold: 2, cooldownMs: 100, nowMs: i },
        ),
      ).rejects.toThrow('down');
    }

    await expect(
      getBreakerState(redis, 'groq', { cooldownMs: 100, nowMs: 200 }),
    ).resolves.toMatchObject({
      state: 'HALF_OPEN',
    });
    await expect(
      callWithBreaker(redis, 'groq', async () => 'ok', {
        failureThreshold: 2,
        cooldownMs: 100,
        nowMs: 200,
      }),
    ).resolves.toBe('ok');
    await expect(
      getBreakerState(redis, 'groq', { cooldownMs: 100, nowMs: 201 }),
    ).resolves.toMatchObject({
      state: 'CLOSED',
      failures: 0,
    });
  });

  it('reopens when a half-open trial fails', async () => {
    const redis = createRedis();
    await expect(
      callWithBreaker(
        redis,
        'openai',
        async () => {
          throw new Error('first');
        },
        { failureThreshold: 1, cooldownMs: 100, nowMs: 0 },
      ),
    ).rejects.toThrow('first');

    await expect(
      callWithBreaker(
        redis,
        'openai',
        async () => {
          throw new Error('trial');
        },
        { failureThreshold: 1, cooldownMs: 100, nowMs: 101 },
      ),
    ).rejects.toThrow('trial');
    await expect(
      getBreakerState(redis, 'openai', { cooldownMs: 100, nowMs: 102 }),
    ).resolves.toMatchObject({
      state: 'OPEN',
    });
  });
});

describe('stage2 sequential failover', () => {
  const request: LLMRequest = {
    prompt: 'Return JSON',
    maxTokens: 20,
    temperature: 0,
    timeoutMs: 1_000,
  };

  it('uses fallback provider after primary outage', async () => {
    const redis = createRedis();
    const primary = fakeProvider('gemini', 0, 0, async () => {
      throw new Error('gemini outage');
    });
    const fallback = fakeProvider('groq', 0, 0, async () => ({
      text: '{"p_ai":0.8}',
      promptTokens: 10,
      completionTokens: 5,
      costUsd: 0.001,
      latencyMs: 100,
      model: 'fallback-model',
    }));

    await expect(
      callWithFailover(
        redis,
        { provider: primary, apiKey: 'primary-key' },
        { provider: fallback, apiKey: 'fallback-key' },
        request,
        { failureThreshold: 5, cooldownMs: 1_000, nowMs: 0 },
      ),
    ).resolves.toMatchObject({
      providerId: 'groq',
      degraded: false,
      response: { model: 'fallback-model' },
      errors: [{ providerId: 'gemini', message: 'gemini outage' }],
    });
  });

  it('backs off once on a rate limit and keeps the breaker closed after recovery', async () => {
    const redis = createRedis();
    const sleeps: number[] = [];
    let calls = 0;
    const primary = fakeProvider('gemini', 0, 0, async () => {
      calls += 1;
      if (calls === 1) {
        throw new LLMProviderError('gemini', 'Provider returned HTTP 429', { status: 429 });
      }

      return {
        text: '{"p_ai":0.8}',
        promptTokens: 10,
        completionTokens: 5,
        costUsd: 0.001,
        latencyMs: 100,
        model: 'gemini-test',
      };
    });

    await expect(
      callWithFailover(redis, { provider: primary, apiKey: 'primary-key' }, undefined, request, {
        nowMs: 0,
        backoff: {
          delaysMs: [250, 500, 1_000],
          sleep: async (delay) => {
            sleeps.push(delay);
          },
        },
      }),
    ).resolves.toMatchObject({
      providerId: 'gemini',
      degraded: false,
      errors: [],
    });

    expect(calls).toBe(2);
    expect(sleeps).toEqual([250]);
    await expect(getBreakerState(redis, 'gemini', { nowMs: 1 })).resolves.toMatchObject({
      state: 'CLOSED',
      failures: 0,
    });
  });

  it('records one breaker failure after exhausted rate-limit retries', async () => {
    const redis = createRedis();
    let calls = 0;
    const primary = fakeProvider('gemini', 0, 0, async () => {
      calls += 1;
      throw new LLMProviderError('gemini', 'Provider returned HTTP 429', { status: 429 });
    });

    await expect(
      callWithFailover(redis, { provider: primary, apiKey: 'primary-key' }, undefined, request, {
        failureThreshold: 8,
        cooldownMs: 1_000,
        nowMs: 0,
        backoff: {
          delaysMs: [0, 0, 0],
          sleep: async () => undefined,
        },
      }),
    ).resolves.toMatchObject({
      degraded: true,
      errors: [{ providerId: 'gemini', message: 'Provider returned HTTP 429' }],
    });

    expect(calls).toBe(4);
    await expect(
      getBreakerState(redis, 'gemini', { cooldownMs: 1_000, nowMs: 1 }),
    ).resolves.toMatchObject({
      state: 'CLOSED',
      failures: 1,
    });
  });

  it('returns degraded when both providers fail', async () => {
    const redis = createRedis();
    const primary = fakeProvider('gemini', 0, 0, async () => {
      throw new Error('primary failed');
    });
    const fallback = fakeProvider('groq', 0, 0, async () => {
      throw new Error('fallback failed');
    });

    await expect(
      callWithFailover(
        redis,
        { provider: primary, apiKey: 'primary-key' },
        { provider: fallback, apiKey: 'fallback-key' },
        request,
      ),
    ).resolves.toMatchObject({
      degraded: true,
      errors: [
        { providerId: 'gemini', message: 'primary failed' },
        { providerId: 'groq', message: 'fallback failed' },
      ],
    });
  });
});

function fakeProvider(
  id: string,
  promptCost: number,
  completionCost: number,
  call: LLMProvider['call'] = async () => ({
    text: '{"p_ai":0.5}',
    promptTokens: 1,
    completionTokens: 1,
    costUsd: 0,
    latencyMs: 1,
    model: 'fake-model',
  }),
): LLMProvider {
  return {
    id,
    call,
    estimateCostUsd(promptTokens, completionTokens) {
      return promptTokens * promptCost + completionTokens * completionCost;
    },
  };
}

function createRedis(): {
  values: Map<string, string>;
  counters: Map<string, number>;
  expires: Map<string, number>;
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  expire(key: string, seconds: number): Promise<void>;
  incrBy(key: string, increment: number): Promise<number>;
} {
  const values = new Map<string, string>();
  const counters = new Map<string, number>();
  const expires = new Map<string, number>();

  return {
    values,
    counters,
    expires,
    async get(key: string) {
      return values.get(key);
    },
    async set(key: string, value: string) {
      values.set(key, value);
    },
    async expire(key: string, seconds: number) {
      expires.set(key, seconds);
    },
    async incrBy(key: string, increment: number) {
      const next = (counters.get(key) ?? 0) + increment;
      counters.set(key, next);
      return next;
    },
  };
}
