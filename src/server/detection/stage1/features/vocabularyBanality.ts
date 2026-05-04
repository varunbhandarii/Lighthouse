import { TOP_5K_ENGLISH } from '../util/resources';
import { logisticNormalize } from '../util/stats';
import { words } from '../util/tokenize';
import { output } from './helpers';
import type { Feature } from './types';

const COMMON_WORDS = new Set(TOP_5K_ENGLISH);

export const vocabularyBanality: Feature = {
  id: 'vocabulary_banality',
  weight: 0.1,
  extract(text) {
    const commonTokens = words(text).filter((token) => COMMON_WORDS.has(token));
    if (commonTokens.length < 50) {
      return output(0, 0.5);
    }

    const raw = new Set(commonTokens).size / commonTokens.length;
    return output(raw, logisticNormalize(raw, 0.65, 8));
  },
};
