import { keys } from '../storage/keys';
import { appendAudit } from '../storage/audit';
import { saveFlagThresholdOverride } from '../settings/effective';
import { shouldShowRecommendation } from './recommend';
import { thresholdKey } from './posterior';

import type { CalibrationThreshold } from './posterior';
import type { Recommendation } from './recommend';

export interface StoredRecommendation {
  recommendation: Recommendation;
  computedAt: number;
  autoApplied?: {
    from: number;
    to: CalibrationThreshold;
    appliedAt: number;
  };
  manuallyApplied?: {
    from: number;
    to: CalibrationThreshold;
    appliedAt: number;
    moderator: string;
  };
}

interface RecommendationRedis {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string, options?: { expiration?: Date }): Promise<unknown>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<unknown>;
  zAdd(key: string, member: { member: string; score: number }): Promise<unknown>;
  zCard(key: string): Promise<number>;
  zRemRangeByRank(key: string, start: number, stop: number): Promise<unknown>;
}

export async function getStoredRecommendation(
  redis: Pick<RecommendationRedis, 'get'>,
  subredditName: string,
): Promise<StoredRecommendation | null> {
  const raw = await redis.get(keys.recommendation(subredditName));
  return raw ? (JSON.parse(raw) as StoredRecommendation) : null;
}

export async function saveStoredRecommendation(
  redis: Pick<RecommendationRedis, 'set'>,
  subredditName: string,
  stored: StoredRecommendation,
): Promise<void> {
  await redis.set(keys.recommendation(subredditName), JSON.stringify(stored));
}

export async function dismissRecommendation(
  redis: Pick<RecommendationRedis, 'set'>,
  subredditName: string,
  recommendation: Recommendation,
  now = Date.now(),
): Promise<void> {
  await redis.set(
    keys.recommendationDismissed(subredditName),
    recommendationSignature(recommendation),
    {
      expiration: new Date(now + 24 * 60 * 60 * 1000),
    },
  );
}

export async function isRecommendationDismissed(
  redis: Pick<RecommendationRedis, 'get'>,
  subredditName: string,
  recommendation: Recommendation,
): Promise<boolean> {
  if (!shouldShowRecommendation(recommendation)) {
    return false;
  }

  return (
    (await redis.get(keys.recommendationDismissed(subredditName))) ===
    recommendationSignature(recommendation)
  );
}

export async function applyRecommendation(
  redis: Pick<RecommendationRedis, 'hSet' | 'zAdd' | 'zCard' | 'zRemRangeByRank'>,
  subredditName: string,
  recommendation: Recommendation,
  actor: 'auto' | `u/${string}`,
  now = Date.now(),
): Promise<{ from: number; to: CalibrationThreshold }> {
  if (!recommendation.recommended || !shouldShowRecommendation(recommendation)) {
    throw new Error('No threshold change is currently recommended.');
  }

  await saveFlagThresholdOverride(redis, subredditName, recommendation.recommended, now);
  await appendAudit(redis, subredditName, {
    type: actor === 'auto' ? 'CALIBRATION_AUTO_APPLIED' : 'CALIBRATION_APPLIED',
    actor,
    ts: now,
    meta: {
      from: recommendation.current,
      to: recommendation.recommended,
      evidenceCount: recommendation.evidenceCount,
      thresholdKey: thresholdKey(recommendation.recommended),
    },
  });

  return { from: recommendation.current, to: recommendation.recommended };
}

export async function undoRecommendationApplication(
  redis: Pick<RecommendationRedis, 'hSet' | 'zAdd' | 'zCard' | 'zRemRangeByRank'>,
  subredditName: string,
  applied: { from: number; to: number; appliedAt: number },
  actor: `u/${string}`,
  now = Date.now(),
): Promise<void> {
  await saveFlagThresholdOverride(redis, subredditName, applied.from, now);
  await appendAudit(redis, subredditName, {
    type: 'CALIBRATION_UNDONE',
    actor,
    ts: now,
    meta: {
      from: applied.to,
      to: applied.from,
      originalAppliedAt: applied.appliedAt,
    },
  });
}

function recommendationSignature(recommendation: Recommendation): string {
  return [
    recommendation.reason,
    recommendation.current.toFixed(2),
    recommendation.recommended?.toFixed(2) ?? 'none',
    recommendation.evidenceCount,
  ].join(':');
}
