import { describe, expect, it } from 'vitest';

import {
  BANAL_PHRASES,
  BANAL_PHRASES_VERSION,
  CONCLUSION_MARKERS,
  CONTRACTIONS,
  CONTRACTION_PATTERNS,
  HEDGING_ADVERBS,
  TOP_5K_ENGLISH,
} from '../../src/server/detection/stage1/util/resources';

describe('stage1 resource bundle', () => {
  it('exports the top 5k English words as a frozen list', () => {
    expect(TOP_5K_ENGLISH.size).toBe(5000);
    expect(Object.isFrozen(TOP_5K_ENGLISH)).toBe(true);
    expect(TOP_5K_ENGLISH.slice(0, 5)).toEqual(['the', 'of', 'and', 'to', 'a']);
  });

  it('exports frozen phrase dictionaries', () => {
    expect(BANAL_PHRASES_VERSION).toBe('banal-phrases-v1');
    expect(Object.isFrozen(BANAL_PHRASES)).toBe(true);
    expect(Object.isFrozen(HEDGING_ADVERBS)).toBe(true);
    expect(Object.isFrozen(CONCLUSION_MARKERS)).toBe(true);
    expect(Object.isFrozen(CONTRACTION_PATTERNS)).toBe(true);
    expect(BANAL_PHRASES).toContain('it is important to note');
    expect(HEDGING_ADVERBS).toContain('typically');
    expect(CONCLUSION_MARKERS).toContain('in conclusion');
  });

  it('matches common contractions', () => {
    expect("I don't think you're wrong.".match(CONTRACTIONS)).toEqual(["don't", "you're"]);
  });
});
