import { describe, expect, it } from 'vitest';

import { bucketForLength, median, seededShuffle } from '../../scripts/benchmark/shared.mjs';

describe('benchmark fixture helpers', () => {
  it('maps character counts to the planned length buckets', () => {
    expect(bucketForLength(80)).toBe('short');
    expect(bucketForLength(200)).toBe('short');
    expect(bucketForLength(201)).toBe('medium');
    expect(bucketForLength(800)).toBe('medium');
    expect(bucketForLength(801)).toBe('long');
    expect(bucketForLength(3000)).toBe('long');
    expect(bucketForLength(3001)).toBe('out-of-range');
  });

  it('computes medians for odd and even inputs', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([10, 2, 4, 8])).toBe(6);
  });

  it('shuffles deterministically for reproducible splits', () => {
    const input = ['a', 'b', 'c', 'd', 'e'];

    expect(seededShuffle(input, 42)).toEqual(seededShuffle(input, 42));
    expect(seededShuffle(input, 42)).not.toEqual(input);
  });
});
