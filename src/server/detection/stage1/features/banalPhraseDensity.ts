import { BANAL_PHRASES } from '../util/resources';
import { logisticNormalize } from '../util/stats';
import { words } from '../util/tokenize';
import { escapeRegExp, output, uniqueFirst } from './helpers';
import type { Feature } from './types';

export const banalPhraseDensity: Feature = {
  id: 'banal_phrase_density',
  weight: 0.2,
  extract(text) {
    const tokens = words(text);
    if (tokens.length === 0) {
      return output(0, 0);
    }

    const matches: string[] = [];
    for (const phrase of BANAL_PHRASES) {
      const pattern = new RegExp(`\\b${escapeRegExp(phrase)}\\b`, 'gi');
      const phraseMatches = text.match(pattern);
      if (phraseMatches) {
        matches.push(...Array.from({ length: phraseMatches.length }, () => phrase));
      }
    }

    const raw = (matches.length * 100) / tokens.length;
    return output(raw, logisticNormalize(raw, 0.8, 4), uniqueFirst(matches, 5));
  },
};
