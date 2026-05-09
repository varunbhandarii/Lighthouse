import { describe, expect, it } from 'vitest';

import {
  buildFeedbackSeedPlan,
  seedValidationFeedback,
} from '../../src/server/validation/feedbackSeed';
import { keys } from '../../src/server/storage/keys';

describe('feedback validation seed', () => {
  it('builds a bounded 60-80 item plan with high and borderline feedback', () => {
    const records = buildFeedbackSeedPlan('LighthouseLab', { count: 120, now: 1_000 });

    expect(records).toHaveLength(80);
    expect(records.some((record) => record.pAi >= 0.85 && record.feedback === 'YES')).toBe(true);
    expect(records.some((record) => record.pAi >= 0.85 && record.feedback === 'NO')).toBe(true);
    expect(records.some((record) => record.pAi >= 0.65 && record.pAi < 0.85)).toBe(true);
  });

  it('writes verdicts, feedback, posterior updates, dashboard rows, and audit entries', async () => {
    const redis = createRedis();

    const summary = await seedValidationFeedback(redis, 'LighthouseLab', {
      count: 60,
      now: Date.UTC(2026, 4, 4, 14),
      flagThreshold: 0.65,
    });

    expect(summary.generated).toBe(60);
    expect(summary.posteriorUpdates).toBeGreaterThanOrEqual(60);
    expect(summary.flaggedCount).toBeGreaterThan(0);
    expect(summary.topAuthors.length).toBeGreaterThan(0);
    expect(await redis.zCard(keys.flagged('LighthouseLab'))).toBe(summary.flaggedCount);
    expect(await redis.zCard(keys.feedback('LighthouseLab'))).toBe(60);
    expect(await redis.zCard(keys.audit('LighthouseLab'))).toBe(60);
    expect((await redis.hGetAll(keys.calibration('LighthouseLab', '0.65'))).updatedAt).toBeTruthy();
  });
});

function createRedis() {
  const strings = new Map<string, string>();
  const hashes = new Map<string, Record<string, string>>();
  const sets = new Map<string, Array<{ member: string; score: number }>>();

  return {
    async get(key: string) {
      return strings.get(key);
    },
    async set(key: string, value: string) {
      strings.set(key, value);
    },
    async expire() {
      return undefined;
    },
    async hGetAll(key: string) {
      return hashes.get(key) ?? {};
    },
    async hSet(key: string, fieldValues: Record<string, string>) {
      hashes.set(key, { ...(hashes.get(key) ?? {}), ...fieldValues });
    },
    async hSetNX(key: string, field: string, value: string) {
      const hash = hashes.get(key) ?? {};
      if (hash[field] !== undefined) {
        hashes.set(key, hash);
        return 0;
      }
      hashes.set(key, { ...hash, [field]: value });
      return 1;
    },
    async hIncrBy(key: string, field: string, increment: number) {
      const hash = hashes.get(key) ?? {};
      const next = (Number(hash[field]) || 0) + increment;
      hashes.set(key, { ...hash, [field]: String(next) });
      return next;
    },
    async zAdd(key: string, row: { member: string; score: number }) {
      sets.set(key, [...(sets.get(key) ?? []), row]);
    },
    async zIncrBy(key: string, member: string, value: number) {
      const rows = [...(sets.get(key) ?? [])];
      const existing = rows.find((row) => row.member === member);
      if (existing) {
        existing.score += value;
      } else {
        rows.push({ member, score: value });
      }
      sets.set(key, rows);
    },
    async zCard(key: string) {
      return sets.get(key)?.length ?? 0;
    },
    async zRemRangeByRank(key: string, start: number, stop: number) {
      const rows = [...(sets.get(key) ?? [])].sort((a, b) => a.score - b.score);
      rows.splice(start, stop - start + 1);
      sets.set(key, rows);
    },
    async zRemRangeByScore(key: string, min: number, max: number) {
      sets.set(
        key,
        (sets.get(key) ?? []).filter((row) => row.score < min || row.score > max),
      );
    },
  };
}
