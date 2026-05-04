import { describe, expect, it } from 'vitest';

import {
  normalize,
  paragraphs,
  sentences,
  words,
} from '../../src/server/detection/stage1/util/tokenize';

describe('stage1 tokenization utilities', () => {
  it('handles empty and single-word inputs', () => {
    expect(words('')).toEqual([]);
    expect(sentences('')).toEqual([]);
    expect(paragraphs('')).toEqual([]);
    expect(words('Lighthouse')).toEqual(['lighthouse']);
    expect(sentences('Lighthouse')).toEqual(['Lighthouse']);
  });

  it('normalizes markdown links, code blocks, inline code, and nested quotes', () => {
    const text = [
      '> > quoted [link text](https://example.com)',
      '',
      'Visible `inline()` text',
      '',
      '```ts',
      'const hidden = true;',
      '```',
      '![alt words](https://example.com/image.png)',
    ].join('\n');

    expect(normalize(text)).toBe('quoted link text\n\nVisible text\n\nalt words');
  });

  it('splits words on whitespace and punctuation while lowercasing', () => {
    expect(words("Hello, WORLD! Don't over-think it.")).toEqual([
      'hello',
      'world',
      "don't",
      'over',
      'think',
      'it',
    ]);
  });

  it('splits sentences while preserving ellipses and decimals as best effort', () => {
    expect(sentences('Wait... really? Version 3.14 works. Fine')).toEqual([
      'Wait...',
      'really?',
      'Version 3.14 works.',
      'Fine',
    ]);

    expect(sentences('Visit example.com today. Then reply.')).toEqual([
      'Visit example.com today.',
      'Then reply.',
    ]);
  });

  it('splits paragraphs on blank lines after normalization', () => {
    expect(paragraphs('one\n\n\n> two\n\nthree')).toEqual(['one', 'two', 'three']);
  });
});
