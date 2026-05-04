import { logisticNormalize } from '../util/stats';
import { normalize, words } from '../util/tokenize';
import { countMatches, output } from './helpers';
import type { Feature } from './types';

export const emDashDensity: Feature = {
  id: 'em_dash_density',
  weight: 0.1,
  extract(text) {
    const cleaned = normalize(text);
    if (cleaned.length === 0) {
      return output(0, 0);
    }

    const count = countMatches(cleaned, /[\u2014\u2013]/g);
    const raw = (count * 1000) / cleaned.length;
    const dashScore = logisticNormalize(raw, 2, 1.5);
    const punctuationRaw =
      (countMatches(cleaned, /[,;]/g) * 100) / Math.max(1, words(cleaned).length);
    const punctuationScore = logisticNormalize(punctuationRaw, 3, 1.2) * 0.8;
    return output(raw, Math.max(dashScore, punctuationScore));
  },
};
