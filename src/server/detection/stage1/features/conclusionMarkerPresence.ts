import { CONCLUSION_MARKERS } from '../util/resources';
import { paragraphs, sentences } from '../util/tokenize';
import { output } from './helpers';
import type { Feature } from './types';

export const conclusionMarkerPresence: Feature = {
  id: 'conclusion_marker_presence',
  weight: 0.05,
  extract(text) {
    const parts = paragraphs(text);
    const target = parts.length > 1 ? parts.at(-1) : sentences(text).at(-1);
    if (!target) {
      return output(0, 0);
    }

    const lower = target.toLowerCase();
    const marker = CONCLUSION_MARKERS.find((candidate) => lower.startsWith(candidate));
    return output(marker ? 1 : 0, marker ? 1 : 0, marker ? [marker] : undefined);
  },
};
