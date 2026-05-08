import { describe, expect, it } from 'vitest';
import { chooseRecommendation } from '../../src/server/calibration/recommend';

import type { BetaPosterior, CalibrationThreshold } from '../../src/server/calibration/posterior';

describe('threshold recommendation', () => {
  it('waits for enough feedback before recommending a change', () => {
    const result = chooseRecommendation(posteriors({ alpha: 4, beta: 2 }), {
      currentThreshold: 0.75,
    });

    expect(result).toMatchObject({
      recommended: null,
      reason: 'INSUFFICIENT_DATA',
      evidenceCount: 16,
    });
  });

  it('confirms the current threshold when it is already the first qualifying choice', () => {
    const result = chooseRecommendation(posteriors({ alpha: 10, beta: 1 }), {
      currentThreshold: 0.75,
      lowerBound: lowerBounds({ 0.65: 0.62, 0.75: 0.84 }),
    });

    expect(result).toMatchObject({
      recommended: 0.75,
      reason: 'CONFIRMS_CURRENT',
    });
  });

  it('recommends raising the threshold when lower thresholds are not precise enough', () => {
    const result = chooseRecommendation(posteriors({ alpha: 10, beta: 1 }), {
      currentThreshold: 0.65,
      lowerBound: lowerBounds({ 0.65: 0.72, 0.75: 0.81 }),
    });

    expect(result).toMatchObject({
      recommended: 0.75,
      reason: 'RAISE_THRESHOLD',
    });
  });

  it('recommends lowering the threshold when a lower candidate clears the precision bound', () => {
    const result = chooseRecommendation(posteriors({ alpha: 10, beta: 1 }), {
      currentThreshold: 0.85,
      lowerBound: lowerBounds({ 0.65: 0.82 }),
    });

    expect(result).toMatchObject({
      recommended: 0.65,
      reason: 'LOWER_THRESHOLD',
    });
  });

  it('uses the strictest floor when every candidate misses the precision bound', () => {
    const result = chooseRecommendation(posteriors({ alpha: 10, beta: 1 }), {
      currentThreshold: 0.75,
      lowerBound: () => 0.5,
    });

    expect(result).toMatchObject({
      recommended: 0.95,
      reason: 'RAISE_THRESHOLD',
    });
  });

  it('accepts a threshold exactly at the precision boundary', () => {
    const result = chooseRecommendation(posteriors({ alpha: 10, beta: 1 }), {
      currentThreshold: 0.75,
      lowerBound: lowerBounds({ 0.65: 0.79, 0.75: 0.8 }),
    });

    expect(result).toMatchObject({
      recommended: 0.75,
      reason: 'CONFIRMS_CURRENT',
    });
  });
});

function posteriors(seed: Pick<BetaPosterior, 'alpha' | 'beta'>): Record<string, BetaPosterior> {
  return Object.fromEntries(
    ['0.65', '0.75', '0.85', '0.95'].map((threshold, index) => [
      threshold,
      {
        alpha: seed.alpha,
        beta: seed.beta,
        updatedAt: index + 1,
      },
    ]),
  );
}

function lowerBounds(values: Partial<Record<CalibrationThreshold, number>>) {
  return (_posterior: BetaPosterior, threshold: CalibrationThreshold) => values[threshold] ?? 0.2;
}
