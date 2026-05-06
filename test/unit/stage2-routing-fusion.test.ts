import { describe, expect, it } from 'vitest';

import {
  DEFAULT_FUSION_MODE,
  fuseProbabilities,
  logitAverage,
  weightedAverage,
} from '../../src/server/detection/stage2/fusion';
import { decide } from '../../src/server/detection/stage2/router';

const THRESHOLDS = { lo: 0.35, hi: 0.7 };
const ENABLED = { stage2Enabled: true, budgetOk: true, tooShort: false };

describe('stage2 router', () => {
  it('skips text that is too short', () => {
    expect(decide(0.5, THRESHOLDS, { ...ENABLED, tooShort: true })).toEqual({
      runStage2: false,
      reason: 'TOO_SHORT',
    });
  });

  it('skips when the stage2 toggle is disabled', () => {
    expect(decide(0.5, THRESHOLDS, { ...ENABLED, stage2Enabled: false })).toEqual({
      runStage2: false,
      reason: 'STAGE2_DISABLED',
    });
  });

  it('skips when the budget guard is exhausted', () => {
    expect(decide(0.5, THRESHOLDS, { ...ENABLED, budgetOk: false })).toEqual({
      runStage2: false,
      reason: 'BUDGET_EXHAUSTED',
    });
  });

  it('skips confident human scores', () => {
    expect(decide(0.2, THRESHOLDS, ENABLED)).toEqual({
      runStage2: false,
      reason: 'CONFIDENT_HUMAN',
    });
  });

  it('skips confident ai scores', () => {
    expect(decide(0.9, THRESHOLDS, ENABLED)).toEqual({
      runStage2: false,
      reason: 'CONFIDENT_AI',
    });
  });

  it('runs stage2 for gray-zone scores including exact bounds', () => {
    expect(decide(0.35, THRESHOLDS, ENABLED)).toEqual({ runStage2: true, reason: 'GRAY_ZONE' });
    expect(decide(0.55, THRESHOLDS, ENABLED)).toEqual({ runStage2: true, reason: 'GRAY_ZONE' });
    expect(decide(0.7, THRESHOLDS, ENABLED)).toEqual({ runStage2: true, reason: 'GRAY_ZONE' });
  });

  it('rejects invalid probabilities and thresholds', () => {
    expect(() => decide(1.1, THRESHOLDS, ENABLED)).toThrow(RangeError);
    expect(() => decide(0.5, { lo: 0.8, hi: 0.2 }, ENABLED)).toThrow(RangeError);
  });
});

describe('stage2 fusion', () => {
  it('returns stage1 when stage2 was skipped', () => {
    expect(fuseProbabilities(0.42, undefined)).toBe(0.42);
  });

  it('supports weighted probability averaging', () => {
    expect(weightedAverage(0.2, 0.8, 0.7)).toBeCloseTo(0.62);
    expect(fuseProbabilities(0.2, 0.8, { mode: 'weighted', weightLlm: 0.7 })).toBeCloseTo(0.62);
  });

  it('supports logit-space averaging', () => {
    const fused = logitAverage(0.2, 0.8, 0.7);

    expect(fused).toBeGreaterThan(0.5);
    expect(fused).toBeLessThan(0.8);
    expect(fuseProbabilities(0.2, 0.8, { mode: 'logit', weightLlm: 0.7 })).toBeCloseTo(fused);
  });

  it('defaults to the configured logit mode', () => {
    expect(DEFAULT_FUSION_MODE).toBe('logit');
    expect(fuseProbabilities(0.2, 0.8)).toBeCloseTo(logitAverage(0.2, 0.8, 0.8));
  });

  it('rejects invalid probabilities', () => {
    expect(() => fuseProbabilities(-0.1, 0.5)).toThrow(RangeError);
    expect(() => fuseProbabilities(0.5, 1.2)).toThrow(RangeError);
    expect(() => fuseProbabilities(0.5, 0.5, { weightLlm: 1.1 })).toThrow(RangeError);
  });
});
