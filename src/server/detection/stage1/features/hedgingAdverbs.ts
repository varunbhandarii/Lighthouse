import { HEDGING_ADVERBS } from '../util/resources';
import { logisticNormalize } from '../util/stats';
import { words } from '../util/tokenize';
import { output, uniqueFirst } from './helpers';
import type { Feature } from './types';

const HEDGES = new Set(HEDGING_ADVERBS);

export const hedgingAdverbs: Feature = {
  id: 'hedging_adverbs',
  weight: 0.05,
  extract(text) {
    const tokens = words(text);
    if (tokens.length === 0) {
      return output(0, 0);
    }

    const matches = tokens.filter((token) => HEDGES.has(token));
    const raw = (matches.length * 100) / tokens.length;
    return output(raw, logisticNormalize(raw, 2, 1.5), uniqueFirst(matches, 5));
  },
};
