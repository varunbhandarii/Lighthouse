import { TOP_5K_ENGLISH } from '../util/resources';
import { logisticNormalize } from '../util/stats';
import { normalize } from '../util/tokenize';
import { output } from './helpers';
import type { Feature } from './types';

const COMMON_WORDS = new Set(TOP_5K_ENGLISH);
const RAW_WORD_PATTERN = /[A-Za-z][A-Za-z']*/g;

export const spellingErrorRate: Feature = {
  id: 'spelling_error_rate',
  weight: 0.05,
  extract(text) {
    const cleaned = normalize(text);
    const tokens = Array.from(cleaned.matchAll(RAW_WORD_PATTERN), (match) => match[0]);
    if (tokens.length < 50) {
      return output(0, 0.5);
    }

    const errors = tokens.filter((token, index) => isRoughError(token, index)).length;
    const raw = errors / tokens.length;
    const inverseErrorScore = logisticNormalize(-raw, -0.02, 80);
    const averageLength = tokens.reduce((sum, token) => sum + token.length, 0) / tokens.length;
    const wordLengthScore = logisticNormalize(averageLength, 4.8, 0.8);
    return output(raw, Math.max(inverseErrorScore, wordLengthScore));
  },
};

function isRoughError(token: string, index: number): boolean {
  const normalized = token.toLowerCase().replace(/^'+|'+$/g, '');
  if (normalized.length <= 2 || COMMON_WORDS.has(normalized)) {
    return false;
  }

  if (/^[A-Z][a-z]+$/.test(token) && index > 0) {
    return false;
  }

  if (/^[A-Z]{2,}$/.test(token)) {
    return false;
  }

  return true;
}
