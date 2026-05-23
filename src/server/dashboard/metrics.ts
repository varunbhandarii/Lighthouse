import { keys } from '../storage/keys';

import type { VerdictRecord } from '../storage/verdicts';

const DASHBOARD_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;

export interface DashboardMetricRedis {
  zAdd(key: string, member: { member: string; score: number }): Promise<unknown>;
  zIncrBy(key: string, member: string, value: number): Promise<unknown>;
  zRemRangeByScore(key: string, min: number, max: number): Promise<unknown>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<unknown>;
}

export async function recordDashboardVerdict(
  redis: DashboardMetricRedis,
  subredditName: string | undefined,
  verdict: VerdictRecord,
  flagThreshold: number,
  now = Date.now(),
): Promise<void> {
  if (!subredditName || verdict.stage.startsWith('SKIPPED')) {
    return;
  }

  const ts = verdict.ts || now;
  await redis.zAdd(keys.scored(subredditName), {
    member: verdict.contentId,
    score: ts,
  });

  if (verdict.pAi >= flagThreshold) {
    await redis.zAdd(keys.flagged(subredditName), {
      member: verdict.contentId,
      score: ts,
    });
    await redis.zIncrBy(keys.offenders(subredditName), verdict.authorId, 1);
    await redis.hSet(keys.offenderMeta(subredditName), {
      [verdict.authorId]: JSON.stringify({
        authorId: verdict.authorId,
        authorName: verdict.authorName ?? verdict.authorId,
        lastFlagAt: ts,
        lastContentId: verdict.contentId,
      }),
    });
  }

  await redis.zRemRangeByScore(keys.scored(subredditName), 0, now - DASHBOARD_RETENTION_MS);
  await redis.zRemRangeByScore(keys.flagged(subredditName), 0, now - DASHBOARD_RETENTION_MS);
}
