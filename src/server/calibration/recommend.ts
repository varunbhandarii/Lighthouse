import {
  betaLowerBound95,
  CANDIDATE_THRESHOLDS,
  getPosterior,
  observedFeedbackCount,
  posteriorMean,
  thresholdKey,
} from './posterior';
import { LIGHTHOUSE_SETTINGS_DEFAULTS } from '../settings';

import type { BetaPosterior, CalibrationThreshold } from './posterior';

export type RecommendationReason =
  | 'INSUFFICIENT_DATA'
  | 'CONFIRMS_CURRENT'
  | 'RAISE_THRESHOLD'
  | 'LOWER_THRESHOLD';

export interface ThresholdStats {
  threshold: CalibrationThreshold;
  alpha: number;
  beta: number;
  mean: number;
  lowerBound95: number;
  updatedAt: number;
}

export interface Recommendation {
  recommended: CalibrationThreshold | null;
  current: number;
  reason: RecommendationReason;
  posteriors: Record<string, BetaPosterior>;
  stats: Record<string, ThresholdStats>;
  evidenceCount: number;
}

interface RecommendationOptions {
  currentThreshold?: number;
  minEvidenceCount?: number;
  minPrecision?: number;
  lowerBound?: (posterior: BetaPosterior, threshold: CalibrationThreshold) => number;
}

interface RecommendationRedis {
  hGetAll(key: string): Promise<Record<string, string> | undefined>;
}

const DEFAULT_MIN_EVIDENCE = 30;
const DEFAULT_MIN_PRECISION = 0.8;

export async function recommendThreshold(
  redis: RecommendationRedis,
  subredditName: string,
  options: RecommendationOptions = {},
): Promise<Recommendation> {
  const posteriors: Record<string, BetaPosterior> = {};
  for (const threshold of CANDIDATE_THRESHOLDS) {
    posteriors[thresholdKey(threshold)] = await getPosterior(redis, subredditName, threshold);
  }

  return chooseRecommendation(posteriors, {
    currentThreshold: options.currentThreshold ?? LIGHTHOUSE_SETTINGS_DEFAULTS.flagThreshold,
    minEvidenceCount: options.minEvidenceCount,
    minPrecision: options.minPrecision,
    lowerBound: options.lowerBound,
  });
}

export function chooseRecommendation(
  posteriors: Record<string, BetaPosterior>,
  options: Required<Pick<RecommendationOptions, 'currentThreshold'>> &
    Omit<RecommendationOptions, 'currentThreshold'>,
): Recommendation {
  const current = options.currentThreshold;
  const minEvidenceCount = options.minEvidenceCount ?? DEFAULT_MIN_EVIDENCE;
  const minPrecision = options.minPrecision ?? DEFAULT_MIN_PRECISION;
  const lowerBound =
    options.lowerBound ?? ((posterior: BetaPosterior) => betaLowerBound95(posterior));
  const evidenceCount = CANDIDATE_THRESHOLDS.reduce(
    (sum, threshold) => sum + observedFeedbackCount(posteriorFor(posteriors, threshold)),
    0,
  );
  const stats = buildStats(posteriors, lowerBound);

  if (evidenceCount < minEvidenceCount) {
    return {
      recommended: null,
      current,
      reason: 'INSUFFICIENT_DATA',
      posteriors,
      stats,
      evidenceCount,
    };
  }

  for (const threshold of CANDIDATE_THRESHOLDS) {
    const posterior = posteriorFor(posteriors, threshold);
    if (lowerBound(posterior, threshold) >= minPrecision) {
      return {
        recommended: threshold,
        current,
        reason: recommendationReason(threshold, current),
        posteriors,
        stats,
        evidenceCount,
      };
    }
  }

  const fallback = 0.95;
  return {
    recommended: fallback,
    current,
    reason: recommendationReason(fallback, current),
    posteriors,
    stats,
    evidenceCount,
  };
}

export function shouldShowRecommendation(recommendation: Recommendation): boolean {
  return recommendation.recommended !== null && recommendation.reason !== 'CONFIRMS_CURRENT';
}

function buildStats(
  posteriors: Record<string, BetaPosterior>,
  lowerBound: (posterior: BetaPosterior, threshold: CalibrationThreshold) => number,
): Record<string, ThresholdStats> {
  return Object.fromEntries(
    CANDIDATE_THRESHOLDS.map((threshold) => {
      const posterior = posteriorFor(posteriors, threshold);
      return [
        thresholdKey(threshold),
        {
          threshold,
          alpha: posterior.alpha,
          beta: posterior.beta,
          mean: posteriorMean(posterior),
          lowerBound95: lowerBound(posterior, threshold),
          updatedAt: posterior.updatedAt,
        },
      ];
    }),
  );
}

function posteriorFor(
  posteriors: Record<string, BetaPosterior>,
  threshold: CalibrationThreshold,
): BetaPosterior {
  return posteriors[thresholdKey(threshold)] ?? { alpha: 1, beta: 1, updatedAt: 0 };
}

function recommendationReason(
  recommended: CalibrationThreshold,
  current: number,
): Exclude<RecommendationReason, 'INSUFFICIENT_DATA'> {
  if (Math.abs(recommended - current) < 0.04) {
    return 'CONFIRMS_CURRENT';
  }

  return recommended > current ? 'RAISE_THRESHOLD' : 'LOWER_THRESHOLD';
}
