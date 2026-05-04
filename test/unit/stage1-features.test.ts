import { describe, expect, it } from 'vitest';

import {
  STAGE1_FEATURES,
  banalPhraseDensity,
  conclusionMarkerPresence,
  emDashDensity,
  hedgingAdverbs,
  lackOfPersonalMarkers,
  listFormattingRatio,
  paragraphParallelism,
  sentenceLengthVariance,
  smartQuoteRatio,
  spellingErrorRate,
  vocabularyBanality,
} from '../../src/server/detection/stage1/features';
import { TOP_5K_ENGLISH } from '../../src/server/detection/stage1/util/resources';

describe('stage1 feature registry', () => {
  it('exports eleven importable features with unique ids', () => {
    expect(STAGE1_FEATURES).toHaveLength(11);
    expect(new Set(STAGE1_FEATURES.map((feature) => feature.id)).size).toBe(11);
    expect(STAGE1_FEATURES.every((feature) => feature.extract('hello').score >= 0)).toBe(true);
  });
});

describe('lexical features', () => {
  it('scores banal phrase density with evidence', () => {
    expect(banalPhraseDensity.extract('plain human wording').score).toBeLessThan(0.1);

    const one = banalPhraseDensity.extract('It is important to note that this matters.');
    expect(one.score).toBeCloseTo(0.997, 2);
    expect(one.evidence).toEqual(['it is important to note']);

    const five = banalPhraseDensity.extract(
      'It is important to note, in conclusion, in the digital age, it goes without saying, a wide range of people see a nuanced understanding.',
    );
    expect(five.raw).toBeGreaterThan(one.raw);
  });

  it('scores dash, quote, and list formatting signals', () => {
    expect(emDashDensity.extract('No dash here at all.').score).toBeLessThan(0.2);
    expect(
      emDashDensity.extract('A \u2014 B \u2014 C \u2014 D in one paragraph.').score,
    ).toBeGreaterThan(0.7);
    expect(
      emDashDensity.extract('A \u2013 B \u2013 C \u2013 D in one paragraph.').raw,
    ).toBeGreaterThan(0);

    expect(smartQuoteRatio.extract('"hello" and \'there\'').score).toBeLessThan(0.1);
    expect(
      smartQuoteRatio.extract('\u201chello\u201d and \u2018there\u2019').score,
    ).toBeGreaterThan(0.75);

    expect(
      listFormattingRatio.extract(['- one', '- two', '- three', 'plain line'].join('\n')).score,
    ).toBeCloseTo(1, 3);
    expect(
      listFormattingRatio.extract(['1. one', '2. two', '3. three', 'plain line'].join('\n')).raw,
    ).toBe(0.75);
  });
});

describe('structural features', () => {
  it('scores sentence burstiness', () => {
    const uneven =
      'One two three four five. One two three four five six seven eight nine ten eleven twelve. One two three four five six seven eight. One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twentyone twentytwo twentythree twentyfour twentyfive twentysix twentyseven twentyeight twentynine thirty. One two three four.';
    const even =
      'One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen. One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen. One two three four five six seven eight nine ten eleven twelve thirteen fourteen. One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen. One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen.';

    expect(sentenceLengthVariance.extract(uneven).score).toBeLessThan(0.4);
    expect(sentenceLengthVariance.extract(even).score).toBeGreaterThan(0.7);
    expect(sentenceLengthVariance.extract('Too short. Still short.').score).toBe(0.5);
  });

  it('scores paragraph parallelism and conclusion markers', () => {
    const parallel = [
      'Firstly, one point.',
      'Secondly, another point.',
      'Thirdly, a point.',
      'Finally, done.',
    ].join('\n\n');
    expect(paragraphParallelism.extract(parallel).score).toBeGreaterThan(0.8);
    expect(paragraphParallelism.extract('one\n\ntwo').score).toBe(0);
    expect(paragraphParallelism.extract('same shape\n\nsame shape\n\nsame shape').score).toBe(1);

    expect(conclusionMarkerPresence.extract('The point stands. In conclusion, yes.').score).toBe(1);
    expect(conclusionMarkerPresence.extract('One paragraph.\n\nOverall, yes.').evidence).toEqual([
      'overall',
    ]);
    expect(conclusionMarkerPresence.extract('The point stands. That is all.').score).toBe(0);
  });

  it('scores hedging adverbs', () => {
    const filler = Array.from({ length: 96 }, (_, index) => `word${index}`).join(' ');
    const text = `${filler} generally typically often arguably`;
    expect(hedgingAdverbs.extract(text).raw).toBeCloseTo(4, 3);
    expect(hedgingAdverbs.extract(text).score).toBeGreaterThan(0.7);
    expect(hedgingAdverbs.extract('plain words only').score).toBeLessThan(0.1);
  });
});

describe('stylistic features', () => {
  it('scores vocabulary banality using common-word TTR', () => {
    const uniqueCommon = TOP_5K_ENGLISH.slice(0, 76);
    const text = [...uniqueCommon, ...TOP_5K_ENGLISH.slice(0, 24)].join(' ');
    expect(vocabularyBanality.extract(text).score).toBeGreaterThan(0.7);
    expect(
      vocabularyBanality.extract(Array.from({ length: 80 }, () => 'the').join(' ')).score,
    ).toBeLessThan(0.1);
    expect(vocabularyBanality.extract('too short for stable ttr').score).toBe(0.5);
  });

  it('scores lack of personal markers', () => {
    const impersonal = Array.from({ length: 300 }, () => 'the').join(' ');
    const personal = `${Array.from({ length: 292 }, () => 'the').join(' ')} I me my mine myself don't can't I'm`;

    expect(lackOfPersonalMarkers.extract(impersonal).score).toBeGreaterThan(0.85);
    expect(lackOfPersonalMarkers.extract(personal).score).toBeLessThan(0.1);
    expect(lackOfPersonalMarkers.extract('short text').score).toBe(0.5);
  });

  it('scores low spelling-error rates as AI-like', () => {
    const clean = Array.from({ length: 120 }, () => 'the').join(' ');
    const typo = Array.from({ length: 100 }, (_, index) =>
      index % 34 === 0 ? 'zzwrongg' : 'the',
    ).join(' ');

    expect(spellingErrorRate.extract(clean).score).toBeGreaterThan(0.7);
    expect(spellingErrorRate.extract(typo).score).toBeLessThan(0.5);
    expect(spellingErrorRate.extract('short text').score).toBe(0.5);
  });
});
