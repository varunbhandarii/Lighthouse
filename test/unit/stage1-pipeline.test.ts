import { describe, expect, it } from 'vitest';

import { score } from '../../src/server/detection/stage1/pipeline';
import { STAGE1_FEATURES } from '../../src/server/detection/stage1/features';
import { DEFAULT_STAGE1_WEIGHTS } from '../../src/server/detection/stage1/weights';
import { keys } from '../../src/server/storage/keys';

describe('stage1 pipeline', () => {
  it('uses compiled weights when Redis has no subreddit override', async () => {
    const verdict = await score('This is a sufficiently long piece of text for scoring.', {
      kind: 'post',
      subredditName: 'LighthouseLab',
      redis: {
        async get() {
          return undefined;
        },
      },
    });

    expect(verdict.weightsVersion).toBe(DEFAULT_STAGE1_WEIGHTS.version);
    expect(Object.keys(verdict.features)).toEqual(STAGE1_FEATURES.map((feature) => feature.id));
    expect(verdict.pAi).toBeGreaterThanOrEqual(0);
    expect(verdict.pAi).toBeLessThanOrEqual(1);
  });

  it('loads subreddit weights from Redis before scoring', async () => {
    const weights = {
      ...DEFAULT_STAGE1_WEIGHTS,
      version: 'test-override',
      bias: 0,
      weights: Object.fromEntries(STAGE1_FEATURES.map((feature) => [feature.id, 0])),
    };
    const verdict = await score('This is another sufficiently long piece of text for scoring.', {
      kind: 'comment',
      subredditName: 'LighthouseLab',
      redis: {
        async get(key) {
          return key === keys.cfgWeights('LighthouseLab') ? JSON.stringify(weights) : undefined;
        },
      },
    });

    expect(verdict.weightsVersion).toBe('test-override');
    expect(verdict.pAi).toBe(0.5);
  });

  it('scores a 500 character input well under the local latency budget', async () => {
    const text = Array.from({ length: 100 }, () => 'ordinary').join(' ');
    const started = performance.now();

    await score(text);

    expect(performance.now() - started).toBeLessThan(100);
  });
});
