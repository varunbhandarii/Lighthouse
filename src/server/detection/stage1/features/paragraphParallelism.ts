import { paragraphs, words } from '../util/tokenize';
import { output } from './helpers';
import type { Feature } from './types';

const SEQUENCE_MARKERS = new Set([
  'first',
  'firstly',
  'second',
  'secondly',
  'third',
  'thirdly',
  'finally',
  'moreover',
  'furthermore',
  'additionally',
  'lastly',
]);

export const paragraphParallelism: Feature = {
  id: 'paragraph_parallelism',
  weight: 0.1,
  extract(text) {
    const parts = paragraphs(text);
    if (parts.length < 3) {
      return output(0, 0);
    }

    const openings = parts.map((part) => words(part).slice(0, 3));
    const matches = openings.filter((opening, index) => {
      const first = opening[0] ?? '';
      if (SEQUENCE_MARKERS.has(first)) {
        return true;
      }

      const previous = openings[index - 1];
      const next = openings[index + 1];
      return (
        openingSignature(opening) === openingSignature(previous) ||
        openingSignature(opening) === openingSignature(next)
      );
    }).length;

    const parallelRaw = matches / parts.length;
    const fragmentationRaw = Math.min(1, (parts.length - 1) / 4);
    const raw = Math.max(parallelRaw, fragmentationRaw);
    return output(raw, raw);
  },
};

function openingSignature(opening?: string[]): string {
  if (!opening || opening.length === 0) {
    return '';
  }

  return opening.map((token) => tokenShape(token)).join('-');
}

function tokenShape(token: string): string {
  if (SEQUENCE_MARKERS.has(token)) {
    return 'sequence';
  }

  if (/^\d+$/.test(token)) {
    return 'number';
  }

  return token.length <= 3 ? 'short' : 'word';
}
