import { describe, expect, it } from 'vitest';

import { combine, extractFeatures, scoreText } from '../../src/server/detection/stage1/combiner';
import { STAGE1_FEATURES } from '../../src/server/detection/stage1/features';
import type { Stage1Weights } from '../../src/server/detection/stage1/combiner';
import { bootstrapStage1Weights } from '../../src/server/detection/stage1/weights';
import { keys } from '../../src/server/storage/keys';

describe('stage1 combiner', () => {
  it('returns 0.5 for all-zero outputs, weights, and bias', () => {
    const outputs = Object.fromEntries(
      STAGE1_FEATURES.map((feature) => [feature.id, { score: 0, raw: 0 }]),
    );
    const weights = Object.fromEntries(STAGE1_FEATURES.map((feature) => [feature.id, 0]));

    expect(combine(outputs, weights, 0, 'test').pAi).toBe(0.5);
  });

  it('extracts all registered features before scoring text', () => {
    const weights: Stage1Weights = {
      version: 'test',
      trainedAt: '2026-05-04T00:00:00.000Z',
      bias: 0,
      weights: Object.fromEntries(STAGE1_FEATURES.map((feature) => [feature.id, 0])),
      featureOrder: STAGE1_FEATURES.map((feature) => feature.id),
    };

    expect(Object.keys(extractFeatures('plain text'))).toEqual(weights.featureOrder);
    expect(scoreText('plain text', weights).weightsVersion).toBe('test');
  });

  it('bootstraps trained weights into the subreddit Redis namespace', async () => {
    const writes = new Map<string, string>();
    const weights: Stage1Weights = {
      version: 'test',
      trainedAt: '2026-05-04T00:00:00.000Z',
      bias: 0.25,
      weights: { feature: 1 },
      featureOrder: ['feature'],
    };

    await bootstrapStage1Weights(
      {
        async set(key, value) {
          writes.set(key, value);
        },
      },
      'LighthouseLab',
      weights,
    );

    expect(JSON.parse(writes.get(keys.cfgWeights('LighthouseLab')) ?? '{}')).toEqual(weights);
  });
});
