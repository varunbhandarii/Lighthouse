import { logisticNormalize, variance } from '../util/stats';
import { sentences, words } from '../util/tokenize';
import { output } from './helpers';
import type { Feature } from './types';

export const sentenceLengthVariance: Feature = {
  id: 'sentence_length_variance',
  weight: 0.15,
  extract(text) {
    const lengths = sentences(text).map((sentence) => words(sentence).length);
    if (lengths.length < 3) {
      return output(0, 0.5);
    }

    const raw = variance(lengths);
    const averageLength = lengths.reduce((sum, value) => sum + value, 0) / lengths.length;
    const steadySentenceScore = logisticNormalize(averageLength, 12, 0.4);
    const burstinessPenalty = raw > 20 ? 0.5 : 1;
    return output(raw, steadySentenceScore * burstinessPenalty);
  },
};
