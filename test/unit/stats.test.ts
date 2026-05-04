import { describe, expect, it } from 'vitest';

import {
  logisticNormalize,
  percentile,
  stdev,
  variance,
} from '../../src/server/detection/stage1/util/stats';

describe('stage1 text statistics helpers', () => {
  it('computes population variance and standard deviation', () => {
    expect(variance([])).toBe(0);
    expect(variance([2, 4, 4, 4, 5, 5, 7, 9])).toBe(4);
    expect(stdev([2, 4, 4, 4, 5, 5, 7, 9])).toBe(2);
  });

  it('computes interpolated percentiles with clamping', () => {
    expect(percentile([], 0.5)).toBe(0);
    expect(percentile([42], 0.5)).toBe(42);
    expect(percentile([10, 20, 30, 40], 0)).toBe(10);
    expect(percentile([10, 20, 30, 40], 0.5)).toBe(25);
    expect(percentile([10, 20, 30, 40], 1)).toBe(40);
    expect(percentile([10, 20, 30, 40], 2)).toBe(40);
  });

  it('maps values into a bounded logistic range', () => {
    expect(logisticNormalize(10, 10, 1)).toBeCloseTo(0.5, 6);
    expect(logisticNormalize(12, 10, 1)).toBeGreaterThan(0.5);
    expect(logisticNormalize(8, 10, 1)).toBeLessThan(0.5);
    expect(logisticNormalize(8, 10, 0)).toBe(0);
    expect(logisticNormalize(10, 10, 0)).toBe(1);
  });
});
