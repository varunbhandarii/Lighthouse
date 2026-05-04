import { CONTRACTIONS } from '../util/resources';
import { words } from '../util/tokenize';
import { clamp01, output } from './helpers';
import type { Feature } from './types';

const FIRST_PERSON = new Set(['i', 'me', 'my', 'mine', 'myself']);

export const lackOfPersonalMarkers: Feature = {
  id: 'lack_of_personal_markers',
  weight: 0.1,
  extract(text) {
    const tokens = words(text);
    if (tokens.length < 50) {
      return output(0, 0.5);
    }

    const pronouns = tokens.filter((token) => FIRST_PERSON.has(token)).length;
    const contractions = Array.from(text.matchAll(new RegExp(CONTRACTIONS.source, 'gi'))).length;
    const markers = pronouns + contractions;
    const raw = clamp01(1 - markers / (tokens.length / 40));
    return output(raw, raw);
  },
};
