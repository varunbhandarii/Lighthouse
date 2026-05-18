import { describe, expect, it } from 'vitest';

import { score } from '../../src/server/detection/pipeline';
import { keys } from '../../src/server/storage/keys';
import type {
  LLMProvider,
  LLMRequest,
  LLMResponse,
} from '../../src/server/detection/stage2/providers';

const BODY = Array.from({ length: 80 }, () => 'ordinary').join(' ');

describe('unified detection pipeline', () => {
  it('routes gray-zone content through Stage 2 and returns a fused verdict', async () => {
    const redis = createRedis();
    const provider = fakeProvider(async () => stage2Response(0.82));

    const verdict = await score(BODY, {
      redis,
      settings: settingsSource({
        enableStage2: true,
        geminiApiKey: 'gemini-key',
        minBodyLength: 1,
        stage2ThresholdLow: 0,
        stage2ThresholdHigh: 1,
        dailyBudgetUsd: 1,
      }),
      subredditName: 'LighthouseLab',
      kind: 'comment',
      primaryProvider: provider,
    });

    expect(verdict).toMatchObject({
      stage: 'STAGE_1_2',
      pStage2: 0.82,
      promptVersion: 'stage2_v1',
      model: 'fake-model',
      routingReason: 'GRAY_ZONE',
    });
    expect(verdict.pAi).toBeGreaterThanOrEqual(0);
    expect(verdict.pAi).toBeLessThanOrEqual(1);
  });

  it('reads Devvit-style getAll settings when scoring submitted content', async () => {
    const redis = createRedis();
    const provider = fakeProvider(async () => stage2Response(0.78));

    const verdict = await score(BODY, {
      redis,
      settings: settingsSourceFromGetAll({
        enableStage2: true,
        llmApiKey: 'gemini-key',
        llmProvider: 'gemini_flash',
        minBodyLength: 1,
        thresholdLow: 0,
        thresholdHigh: 1,
        dailyBudgetUSD: 1,
      }),
      subredditName: 'LighthouseLab',
      kind: 'post',
      primaryProvider: provider,
    });

    expect(verdict).toMatchObject({
      stage: 'STAGE_1_2',
      pStage2: 0.78,
      routingReason: 'GRAY_ZONE',
    });
  });

  it('lets individual settings override getAll settings when both are available', async () => {
    const redis = createRedis();
    const provider = fakeProvider(async () => stage2Response(0.78));

    const verdict = await score(BODY, {
      redis,
      settings: {
        async getAll() {
          return {
            enableStage2: false,
            llmApiKey: 'gemini-key',
            thresholdLow: 0,
            thresholdHigh: 1,
            minBodyLength: 1,
          };
        },
        async get(name) {
          return name === 'enableStage2' ? true : undefined;
        },
      },
      subredditName: 'LighthouseLab',
      kind: 'post',
      primaryProvider: provider,
    });

    expect(verdict.stage).toBe('STAGE_1_2');
  });

  it('uses cached Stage 2 verdicts without calling the provider again', async () => {
    const redis = createRedis();
    let calls = 0;
    const provider = fakeProvider(async () => {
      calls += 1;
      return stage2Response(0.74);
    });
    const ctx = {
      redis,
      settings: settingsSource({
        enableStage2: true,
        geminiApiKey: 'gemini-key',
        minBodyLength: 1,
        stage2ThresholdLow: 0,
        stage2ThresholdHigh: 1,
        dailyBudgetUsd: 1,
      }),
      subredditName: 'LighthouseLab',
      kind: 'post' as const,
      primaryProvider: provider,
    };

    await expect(score(BODY, ctx)).resolves.toMatchObject({ stage: 'STAGE_1_2' });
    await expect(score(BODY, ctx)).resolves.toMatchObject({
      stage: 'STAGE_1_2_CACHED',
      pStage2: 0.74,
      model: 'fake-model',
    });
    expect(calls).toBe(1);
  });

  it('retries exactly once after bad JSON and tracks parse failures', async () => {
    const redis = createRedis();
    let calls = 0;
    const provider = fakeProvider(async () => {
      calls += 1;
      return calls === 1
        ? {
            ...stage2Response(0.5),
            text: 'not json',
          }
        : stage2Response(0.78);
    });

    await expect(
      score(BODY, {
        redis,
        settings: settingsSource({
          enableStage2: true,
          geminiApiKey: 'gemini-key',
          minBodyLength: 1,
          stage2ThresholdLow: 0,
          stage2ThresholdHigh: 1,
          dailyBudgetUsd: 1,
        }),
        subredditName: 'LighthouseLab',
        kind: 'comment',
        primaryProvider: provider,
        now: new Date('2026-05-06T12:00:00.000Z'),
      }),
    ).resolves.toMatchObject({
      stage: 'STAGE_1_2',
      pStage2: 0.78,
    });

    expect(calls).toBe(2);
    expect(
      redis.counters.get(keys.stage2Metric('LighthouseLab', '20260506', 'parse_failure')),
    ).toBe(1);
  });

  it('falls back to Stage 1 when the retry also fails validation', async () => {
    const redis = createRedis();
    let calls = 0;
    const provider = fakeProvider(async () => {
      calls += 1;
      return {
        ...stage2Response(0.5),
        text: '{"p_ai":1.2,"verdict_label":"AI","evidence":[]}',
      };
    });

    const verdict = await score(BODY, {
      redis,
      settings: settingsSource({
        enableStage2: true,
        geminiApiKey: 'gemini-key',
        minBodyLength: 1,
        stage2ThresholdLow: 0,
        stage2ThresholdHigh: 1,
        dailyBudgetUsd: 1,
      }),
      subredditName: 'LighthouseLab',
      kind: 'post',
      primaryProvider: provider,
    });

    expect(verdict.stage).toBe('STAGE_2_DEGRADED');
    expect(verdict.routingReason).toBe('PROVIDER_UNAVAILABLE');
    expect(verdict.pStage2).toBeUndefined();
    expect(calls).toBe(2);
  });

  it('records missing LLM key as the reason for a degraded gray-zone score', async () => {
    const verdict = await score(BODY, {
      redis: createRedis(),
      settings: settingsSource({
        enableStage2: true,
        minBodyLength: 1,
        stage2ThresholdLow: 0,
        stage2ThresholdHigh: 1,
      }),
      subredditName: 'LighthouseLab',
      kind: 'post',
    });

    expect(verdict.stage).toBe('STAGE_2_DEGRADED');
    expect(verdict.routingReason).toBe('LLM_KEY_MISSING');
  });
});

function fakeProvider(call: (req: LLMRequest) => Promise<LLMResponse>): LLMProvider {
  return {
    id: 'fake',
    model: 'fake-model',
    call,
    estimateCostUsd(promptTokens, completionTokens) {
      return (promptTokens + completionTokens) / 1_000_000;
    },
  };
}

function stage2Response(pAi: number): LLMResponse {
  return {
    text: JSON.stringify({
      p_ai: pAi,
      verdict_label: pAi >= 0.8 ? 'AI' : 'LIKELY_AI',
      evidence: ['generic phrasing'],
    }),
    promptTokens: 100,
    completionTokens: 30,
    costUsd: 0.0001,
    latencyMs: 50,
    model: 'fake-model',
  };
}

function settingsSource(values: Record<string, unknown>): {
  get<T = string | number | boolean | string[] | undefined>(name: string): Promise<T | undefined>;
} {
  return {
    async get<T = string | number | boolean | string[] | undefined>(name: string) {
      return values[name] as T | undefined;
    },
  };
}

function settingsSourceFromGetAll(values: Record<string, unknown>): {
  getAll<T extends Record<string, unknown> = Record<string, unknown>>(): Promise<T>;
} {
  return {
    async getAll<T extends Record<string, unknown> = Record<string, unknown>>() {
      return values as T;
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
