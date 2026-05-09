import { describe, expect, it, vi } from 'vitest';

import {
  buildWeeklyDigestBody,
  collectWeeklyDigestStats,
  runWeeklyDigest,
} from '../../src/server/scheduler/weeklyDigest';
import { usdToMicrocents } from '../../src/server/detection/stage2/budget';
import { keys } from '../../src/server/storage/keys';

describe('weekly digest', () => {
  it('aggregates scored items, feedback, spend, recommendations, and offenders', async () => {
    const redis = createRedis();
    const now = Date.UTC(2026, 4, 4, 14);
    redis.zAdd(keys.scored('LighthouseLab'), { member: 't3_a', score: now - 1_000 });
    redis.zAdd(keys.scored('LighthouseLab'), { member: 't3_b', score: now - 2_000 });
    redis.zAdd(keys.flagged('LighthouseLab'), { member: 't3_a', score: now - 1_000 });
    redis.zAdd(keys.feedback('LighthouseLab'), {
      member: JSON.stringify({ contentId: 't3_a', feedback: 'YES' }),
      score: now - 500,
    });
    redis.set(
      keys.verdict('t3_a'),
      JSON.stringify({
        contentId: 't3_a',
        authorId: 't2_writer',
        authorName: 'writer',
        pAi: 0.91,
        stage: 'STAGE_1',
        scoreStage1: 0.91,
        evidence: [],
        weightsVersion: 'w1.0',
        ts: now - 1_000,
      }),
    );
    redis.set(
      keys.recommendation('LighthouseLab'),
      JSON.stringify({
        computedAt: now,
        recommendation: {
          current: 0.75,
          recommended: 0.85,
          reason: 'HIGH_FALSE_POSITIVE_RATE',
          evidenceCount: 34,
          candidates: [],
        },
      }),
    );
    redis.set(keys.dashboardPost('LighthouseLab'), 't3_dash');
    redis.set(keys.budget('LighthouseLab', '20260504'), String(usdToMicrocents(0.25)));

    const stats = await collectWeeklyDigestStats(
      redis,
      'LighthouseLab',
      { flagThreshold: 0.75, dailyBudgetUSD: 1 },
      now,
    );
    const body = buildWeeklyDigestBody(stats);

    expect(stats).toMatchObject({
      scoredCount: 2,
      flaggedCount: 1,
      confirmedAiCount: 1,
      precision: 1,
      llmSpendUsd: 0.25,
      llmBudgetUsd: 7,
      topOffenders: [{ authorName: 'writer', count: 1 }],
    });
    expect(body).toContain('Items flagged: 1 (50% flag rate)');
    expect(body).toContain('Recommended threshold: 0.85');
    expect(body).toContain('u/writer: 1 high-confidence flags');
    expect(body).toContain('https://www.reddit.com/r/LighthouseLab/comments/dash');
  });

  it('sends once and skips repeated manual runs for six days', async () => {
    const redis = createRedis();
    const modmail = vi.fn().mockResolvedValue(undefined);
    const now = Date.UTC(2026, 4, 4, 14);

    const first = await runWeeklyDigest({
      redis,
      reddit: { modMail: { createModInboxConversation: modmail } },
      settings: { getAll: async <T extends object>() => ({}) as T },
      subredditName: 'LighthouseLab',
      subredditId: 't5_test',
      actor: 'u/mod',
      now,
    });
    const second = await runWeeklyDigest({
      redis,
      reddit: { modMail: { createModInboxConversation: modmail } },
      settings: { getAll: async <T extends object>() => ({}) as T },
      subredditName: 'LighthouseLab',
      subredditId: 't5_test',
      actor: 'u/mod',
      now: now + 60_000,
    });

    expect(first.status).toBe('sent');
    expect(second).toMatchObject({ status: 'skipped', reason: 'recently_sent' });
    expect(modmail).toHaveBeenCalledTimes(1);
    expect(await redis.get(keys.digestLast('LighthouseLab'))).toBe(String(now));
  });

  it('does not send when the digest setting is disabled', async () => {
    const redis = createRedis();
    const modmail = vi.fn().mockResolvedValue(undefined);

    const result = await runWeeklyDigest({
      redis,
      reddit: { modMail: { createModInboxConversation: modmail } },
      settings: {
        getAll: async <T extends object>() => ({ weeklyDigestEnabled: false }) as T,
      },
      subredditName: 'LighthouseLab',
      subredditId: 't5_test',
    });

    expect(result).toMatchObject({ status: 'skipped', reason: 'disabled' });
    expect(modmail).not.toHaveBeenCalled();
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
    async hGetAll(key: string) {
      return hashes.get(key) ?? {};
    },
    async hSet(key: string, value: Record<string, string>) {
      hashes.set(key, { ...(hashes.get(key) ?? {}), ...value });
    },
    async zAdd(key: string, row: { member: string; score: number }) {
      sets.set(key, [...(sets.get(key) ?? []), row]);
    },
    async zCard(key: string) {
      return sets.get(key)?.length ?? 0;
    },
    async zRemRangeByRank(key: string, start: number, stop: number) {
      const rows = [...(sets.get(key) ?? [])].sort((a, b) => a.score - b.score);
      rows.splice(start, stop - start + 1);
      sets.set(key, rows);
    },
    async zRange(
      key: string,
      start: number,
      stop: number,
      options: { by?: 'rank' | 'score'; reverse?: boolean } = {},
    ) {
      const rows = [...(sets.get(key) ?? [])].sort((a, b) => a.score - b.score);
      if (options.by === 'score') {
        return rows.filter((row) => row.score >= start && row.score <= stop);
      }

      const ranked = options.reverse ? rows.reverse() : rows;
      return ranked.slice(start, stop + 1);
    },
  };
}
