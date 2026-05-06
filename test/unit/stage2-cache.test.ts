import { describe, expect, it } from 'vitest';

import {
  STAGE2_CACHE_TTL_SECONDS,
  buildCacheEntry,
  cacheHitRate,
  cacheMetricKeys,
  cacheMetricsSnapshot,
  contentHash,
  getCached,
  setCached,
} from '../../src/server/detection/stage2/cache';
import { NORMALIZE_MAX_CHARS, normalize } from '../../src/server/detection/stage2/cache/normalize';
import { keys } from '../../src/server/storage/keys';

const BODY = 'Hello **world**! Visit https://example.com and ask u/SomeUser in r/TestSub.';
const RESPONSE = {
  p_ai: 0.78,
  verdict_label: 'LIKELY_AI' as const,
  evidence: ['Hello world'],
};

describe('stage2 cache normalization', () => {
  it('hashes equivalent variants to the same key', () => {
    const variants = [
      'Hello world!',
      '  hello   world!\n ',
      '**Hello** __world__!',
      'Hello world! https://example.com',
      'Hello world! u/example r/example',
      'Hello world! contact@example.com',
    ];
    const hashes = new Set(variants.map(contentHash));

    expect(hashes.size).toBe(1);
  });

  it('keeps superficially similar content distinct', () => {
    const inputs = [
      'Hello world!',
      'Hello worlds!',
      'Hello brave world!',
      'Hello world?',
      'Goodbye world!',
    ];
    const hashes = new Set(inputs.map(contentHash));

    expect(hashes.size).toBe(inputs.length);
  });

  it('normalizes markdown, mentions, urls, whitespace, and casing', () => {
    expect(normalize(BODY)).toBe('hello world! visit and ask in .');
  });

  it('hashes the redacted body so PII changes do not create new cache keys', () => {
    expect(contentHash('Ask u/FirstUser at first@example.com')).toBe(
      contentHash('Ask u/SecondUser at second@example.com'),
    );
  });

  it('hashes only the first 8KB of content', () => {
    const prefix = 'a'.repeat(NORMALIZE_MAX_CHARS);

    expect(contentHash(`${prefix} first ending`)).toBe(contentHash(`${prefix} second ending`));
    expect(normalize(`${prefix} ignored suffix`)).toHaveLength(NORMALIZE_MAX_CHARS);
  });
});

describe('stage2 cache storage', () => {
  it('round trips cache entries with a 30-day ttl', async () => {
    const redis = createRedis();
    const entry = buildCacheEntry(RESPONSE, {
      promptVersion: 'stage2_v1',
      model: 'gemini-2.5-flash',
      cachedAt: 1_767_000_000_000,
    });

    await setCached(redis, BODY, entry);

    await expect(
      getCached(redis, BODY, {
        promptVersion: 'stage2_v1',
        model: 'gemini-2.5-flash',
      }),
    ).resolves.toEqual(entry);
    expect(redis.expires.get(keys.cache(contentHash(BODY)))).toBe(STAGE2_CACHE_TTL_SECONDS);
  });

  it('treats prompt or model changes as misses', async () => {
    const redis = createRedis();
    const entry = buildCacheEntry(RESPONSE, {
      promptVersion: 'stage2_v1',
      model: 'gemini-2.5-flash',
      cachedAt: 1_767_000_000_000,
    });

    await setCached(redis, BODY, entry);

    await expect(
      getCached(redis, BODY, {
        promptVersion: 'stage2_v2',
        model: 'gemini-2.5-flash',
      }),
    ).resolves.toBeNull();
    await expect(
      getCached(redis, BODY, {
        promptVersion: 'stage2_v1',
        model: 'gemini-2.0-flash',
      }),
    ).resolves.toBeNull();

    const replacement = buildCacheEntry(RESPONSE, {
      promptVersion: 'stage2_v2',
      model: 'gemini-2.5-flash',
      cachedAt: 1_767_000_100_000,
    });
    await setCached(redis, BODY, replacement);

    await expect(
      getCached(redis, BODY, {
        promptVersion: 'stage2_v2',
        model: 'gemini-2.5-flash',
      }),
    ).resolves.toEqual(replacement);
  });

  it('returns null for malformed cache entries', async () => {
    const redis = createRedis();
    redis.values.set(keys.cache(contentHash(BODY)), '{"not":"a verdict"}');

    await expect(
      getCached(redis, BODY, {
        promptVersion: 'stage2_v1',
        model: 'gemini-2.5-flash',
      }),
    ).resolves.toBeNull();
  });

  it('increments daily hit and miss counters on every read', async () => {
    const redis = createRedis();
    const now = new Date('2026-05-06T12:00:00.000Z');
    const entry = buildCacheEntry(RESPONSE, {
      promptVersion: 'stage2_v1',
      model: 'gemini-2.5-flash',
      cachedAt: 1_767_000_000_000,
    });
    await setCached(redis, BODY, entry);

    await getCached(redis, BODY, {
      promptVersion: 'stage2_v1',
      model: 'gemini-2.5-flash',
      subredditName: 'LighthouseLab',
      now,
    });
    await getCached(redis, BODY, {
      promptVersion: 'stage2_v2',
      model: 'gemini-2.5-flash',
      subredditName: 'LighthouseLab',
      now,
    });

    expect(redis.counters.get('lh:metrics:LighthouseLab:20260506:cache_hit')).toBe(1);
    expect(redis.counters.get('lh:metrics:LighthouseLab:20260506:cache_miss')).toBe(1);
    expect(redis.expires.get('lh:metrics:LighthouseLab:20260506:cache_hit')).toBe(36 * 60 * 60);
  });
});

describe('stage2 cache metric helpers', () => {
  it('builds metric keys and computes hit rate', () => {
    expect(cacheMetricKeys('LighthouseLab', new Date('2026-05-06T00:00:00.000Z'))).toEqual({
      hitKey: 'lh:metrics:LighthouseLab:20260506:cache_hit',
      missKey: 'lh:metrics:LighthouseLab:20260506:cache_miss',
    });
    expect(cacheHitRate(3, 1)).toBe(0.75);
    expect(
      cacheMetricsSnapshot('LighthouseLab', 3, 1, new Date('2026-05-06T00:00:00.000Z')),
    ).toMatchObject({
      hits: 3,
      misses: 1,
      hitRate: 0.75,
    });
  });
});

function createRedis(): {
  values: Map<string, string>;
  expires: Map<string, number>;
  counters: Map<string, number>;
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  expire(key: string, seconds: number): Promise<void>;
  incrBy(key: string, increment: number): Promise<number>;
} {
  const values = new Map<string, string>();
  const expires = new Map<string, number>();
  const counters = new Map<string, number>();

  return {
    values,
    expires,
    counters,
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
