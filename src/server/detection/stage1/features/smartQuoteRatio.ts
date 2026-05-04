import { countMatches, output } from './helpers';
import type { Feature } from './types';

export const smartQuoteRatio: Feature = {
  id: 'smart_quote_ratio',
  weight: 0.05,
  extract(text) {
    const smartQuotes = countMatches(text, /[\u201c\u201d\u2018\u2019]/g);
    const straightQuotes = countMatches(text, /["']/g);
    const raw = smartQuotes / (smartQuotes + straightQuotes + 1);
    const noQuoteScore = smartQuotes + straightQuotes === 0 ? 0.6 : 0;
    return output(raw, Math.max(raw, noQuoteScore));
  },
};
