import { describe, expect, it } from 'vitest';

import { keys } from '../../src/server/storage/keys';
import { getVerdict, putVerdict, VERDICT_TTL_SECONDS } from '../../src/server/storage/verdicts';
import type { VerdictRecord } from '../../src/server/storage/verdicts';

describe('verdict storage', () => {
  it('round trips verdict records with a 90-day ttl', async () => {
    const values = new Map<string, string>();
    const expires = new Map<string, number>();
    const redis = {
      async get(key: string) {
        return values.get(key);
      },
      async set(key: string, value: string) {
        values.set(key, value);
      },
      async expire(key: string, seconds: number) {
        expires.set(key, seconds);
      },
    };
    const verdict: VerdictRecord = {
      contentId: 't3_example',
      authorId: 't2_author',
      authorName: 'test_author',
      pAi: 0.72,
      stage: 'STAGE_1',
      scoreStage1: 0.72,
      evidence: ['hedging_adverbs: generally'],
      weightsVersion: 'w1.0',
      ts: 1_767_000_000_000,
      features: [
        {
          id: 'hedging_adverbs',
          label: 'Hedging Adverbs',
          score: 0.72,
          raw: 0.12,
          weight: 1.1,
          contribution: 0.792,
        },
      ],
    };

    await putVerdict(redis, verdict);

    expect(await getVerdict(redis, verdict.contentId)).toEqual(verdict);
    expect(expires.get(keys.verdict(verdict.contentId))).toBe(VERDICT_TTL_SECONDS);
  });

  it('returns null for missing verdicts', async () => {
    await expect(
      getVerdict(
        {
          async get() {
            return undefined;
          },
        },
        't1_missing',
      ),
    ).resolves.toBeNull();
  });
});
