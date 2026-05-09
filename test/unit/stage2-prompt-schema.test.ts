import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import {
  buildPrompt,
  PROMPT_VERSION,
  SYSTEM_PROMPT,
} from '../../src/server/detection/stage2/prompts';
import { NORMALIZE_MAX_CHARS } from '../../src/server/detection/stage2/cache/normalize';
import {
  extractJsonObject,
  parseStage2ResponseText,
  Stage2Response,
} from '../../src/server/detection/stage2/schemas/stage2';

describe('stage2 prompt v1', () => {
  it('exports the frozen prompt version', () => {
    expect(PROMPT_VERSION).toBe('stage2_v1');
    expect(SYSTEM_PROMPT).toContain('forensic linguist');
    expect(SYSTEM_PROMPT).toContain('"p_ai"');
    expect(SYSTEM_PROMPT).toContain('Do not penalize ESL writing');
  });

  it('builds a JSON-only classification prompt', () => {
    const prompt = buildPrompt(
      'This sounds unusually polished and generic from u/Example at https://example.com.',
      'comment',
      'changemyview',
    );

    expect(prompt).toContain('subreddit: r/changemyview');
    expect(prompt).toContain('kind: comment');
    expect(prompt).toContain(
      'content: <<<This sounds unusually polished and generic from [USER] at [URL]>>>',
    );
    expect(prompt).not.toContain('u/Example');
    expect(prompt).not.toContain('https://example.com');
    expect(prompt).toContain('Reply with JSON only.');
  });

  it('limits prompt content to the cache-normalized maximum', () => {
    const prompt = buildPrompt('a'.repeat(NORMALIZE_MAX_CHARS + 500), 'post', 'testsub');
    const matches = [...prompt.matchAll(/content: <<<([\s\S]*?)>>>/g)];
    const content = matches.at(-1)?.[1] ?? '';

    expect(content).toHaveLength(NORMALIZE_MAX_CHARS);
  });

  it('can hide subreddit context for later settings support', () => {
    const prompt = buildPrompt('sample body', 'post', 'r/AskHistorians', {
      shareSubredditWithLlm: false,
    });

    expect(prompt).toContain('subreddit: r/[REDACTED]');
    expect(prompt).not.toContain('r/AskHistorians');
  });
});

describe('stage2 response schema', () => {
  it('parses a valid response', () => {
    expect(
      parseStage2ResponseText(
        JSON.stringify({
          p_ai: 0.82,
          verdict_label: 'AI',
          evidence: ['generic structural symmetry'],
        }),
      ),
    ).toEqual({
      p_ai: 0.82,
      verdict_label: 'AI',
      evidence: ['generic structural symmetry'],
    });
  });

  it('extracts the JSON object when a provider adds prose or a code fence', () => {
    expect(
      parseStage2ResponseText(
        'Here is the JSON requested:\n```json\n{"p_ai":0.5,"verdict_label":"UNCERTAIN","evidence":[]}\n```',
      ),
    ).toEqual({
      p_ai: 0.5,
      verdict_label: 'UNCERTAIN',
      evidence: [],
    });
  });

  it('does not stop at braces inside JSON strings', () => {
    expect(
      extractJsonObject(
        'prefix {"p_ai":0.8,"verdict_label":"AI","evidence":["uses {braces} in text"]} suffix',
      ),
    ).toBe('{"p_ai":0.8,"verdict_label":"AI","evidence":["uses {braces} in text"]}');
  });

  it('rejects unknown keys', () => {
    expect(() =>
      Stage2Response.parse({
        p_ai: 0.4,
        verdict_label: 'LIKELY_HUMAN',
        evidence: [],
        explanation: 'extra prose',
      }),
    ).toThrow(ZodError);
  });

  it('rejects out-of-range probabilities', () => {
    expect(() =>
      Stage2Response.parse({
        p_ai: 1.5,
        verdict_label: 'AI',
        evidence: [],
      }),
    ).toThrow(ZodError);
  });

  it('rejects overlong or too many evidence phrases', () => {
    expect(() =>
      Stage2Response.parse({
        p_ai: 0.8,
        verdict_label: 'AI',
        evidence: ['a', 'b', 'c', 'd', 'e', 'f'],
      }),
    ).toThrow(ZodError);

    expect(() =>
      Stage2Response.parse({
        p_ai: 0.8,
        verdict_label: 'AI',
        evidence: ['x'.repeat(201)],
      }),
    ).toThrow(ZodError);
  });
});
