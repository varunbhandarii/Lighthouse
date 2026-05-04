import { normalize } from '../util/tokenize';
import { output } from './helpers';
import type { Feature } from './types';

export const listFormattingRatio: Feature = {
  id: 'list_formatting_ratio',
  weight: 0.05,
  extract(text) {
    const lines = normalize(text)
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length === 0) {
      return output(0, 0);
    }

    const listLines = lines.filter((line) => /^([-*+]\s+|\d+[.)]\s+)/.test(line)).length;
    const raw = listLines / lines.length;
    const blankBreaks = (normalize(text).match(/\n\n/g) ?? []).length;
    const paragraphFragmentation = Math.min(1, blankBreaks / 4);
    return output(raw, Math.max(Math.min(1, raw * 1.5), paragraphFragmentation));
  },
};
