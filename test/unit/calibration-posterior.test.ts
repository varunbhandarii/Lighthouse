import { describe, expect, it } from 'vitest';

import {
  CANDIDATE_THRESHOLDS,
  betaLowerBound95,
  bumpPosterior,
  bumpPosteriorsForFeedback,
  getPosterior,
  observedFeedbackCount,
  posteriorMean,
  thresholdKey,
} from '../../src/server/calibration/posterior';

describe('calibration posterior storage', () => {
  it('round-trips posterior updates with the prior baked in', async () => {
    const redis = createRedis();

    for (let i = 0; i < 5; i += 1) {
      await bumpPosterior(redis, 'LighthouseLab', 0.75, 'YES', 100 + i);
    }
    for (let i = 0; i < 2; i += 1) {
      await bumpPosterior(redis, 'LighthouseLab', 0.75, 'NO', 200 + i);
    }

    await expect(getPosterior(redis, 'LighthouseLab', 0.75)).resolves.toMatchObject({
      alpha: 6,
      beta: 3,
      updatedAt: 201,
    });
  });

  it('bumps every threshold crossed by YES and NO feedback', async () => {
    const redis = createRedis();

    await expect(
      bumpPosteriorsForFeedback(redis, 'LighthouseLab', 0.92, 'YES', 1),
    ).resolves.toEqual([0.65, 0.75, 0.85]);
    await expect(bumpPosteriorsForFeedback(redis, 'LighthouseLab', 0.66, 'NO', 2)).resolves.toEqual(
      [0.65],
    );
    await expect(
      bumpPosteriorsForFeedback(redis, 'LighthouseLab', 0.96, 'UNSURE', 3),
    ).resolves.toEqual([]);

    await expect(getPosterior(redis, 'LighthouseLab', 0.65)).resolves.toMatchObject({
      alpha: 2,
      beta: 2,
    });
    await expect(getPosterior(redis, 'LighthouseLab', 0.75)).resolves.toMatchObject({
      alpha: 2,
      beta: 1,
    });
    await expect(getPosterior(redis, 'LighthouseLab', 0.85)).resolves.toMatchObject({
      alpha: 2,
      beta: 1,
    });
    await expect(getPosterior(redis, 'LighthouseLab', 0.95)).resolves.toMatchObject({
      alpha: 1,
      beta: 1,
      updatedAt: 0,
    });
  });

  it('does not double-bump the same feedback event', async () => {
    const redis = createRedis();

    await expect(
      bumpPosteriorsForFeedback(redis, 'LighthouseLab', 0.92, 'YES', 10, 't3_item:mod:YES'),
    ).resolves.toEqual([0.65, 0.75, 0.85]);
    await expect(
      bumpPosteriorsForFeedback(redis, 'LighthouseLab', 0.92, 'YES', 11, 't3_item:mod:YES'),
    ).resolves.toEqual([]);

    await expect(getPosterior(redis, 'LighthouseLab', 0.85)).resolves.toMatchObject({
      alpha: 2,
      beta: 1,
      updatedAt: 10,
    });
  });

  it('uses stable candidate threshold keys', () => {
    expect(CANDIDATE_THRESHOLDS.map(thresholdKey)).toEqual(['0.65', '0.75', '0.85', '0.95']);
  });
});

describe('calibration posterior statistics', () => {
  it('computes posterior means and observed feedback counts', () => {
    const posterior = { alpha: 6, beta: 3, updatedAt: 1 };

    expect(posteriorMean(posterior)).toBeCloseTo(2 / 3);
    expect(observedFeedbackCount(posterior)).toBe(7);
  });

  it('computes lower credible bounds for known beta distributions', () => {
    expect(betaLowerBound95({ alpha: 8, beta: 2, updatedAt: 0 })).toBeCloseTo(0.49, 1);
    expect(betaLowerBound95({ alpha: 80, beta: 20, updatedAt: 0 })).toBeCloseTo(0.71, 1);
  });
});

function createRedis(): {
  hashes: Map<string, Record<string, string>>;
  hGetAll(key: string): Promise<Record<string, string> | undefined>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<void>;
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hIncrBy(key: string, field: string, increment: number): Promise<number>;
} {
  const hashes = new Map<string, Record<string, string>>();

  return {
    hashes,
    async hGetAll(key: string) {
      return hashes.get(key);
    },
    async hSet(key: string, fieldValues: Record<string, string>) {
      hashes.set(key, {
        ...(hashes.get(key) ?? {}),
        ...fieldValues,
      });
    },
    async hSetNX(key: string, field: string, value: string) {
      const current = hashes.get(key) ?? {};
      if (current[field] !== undefined) {
        return 0;
      }

      hashes.set(key, {
        ...current,
        [field]: value,
      });
      return 1;
    },
    async hIncrBy(key: string, field: string, increment: number) {
      const current = Number.parseInt(hashes.get(key)?.[field] ?? '0', 10);
      const next = current + increment;
      hashes.set(key, {
        ...(hashes.get(key) ?? {}),
        [field]: String(next),
      });
      return next;
    },
  };
}
