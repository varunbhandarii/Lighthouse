import { describe, expect, it } from 'vitest';

import { assertNoOutboundPii, redact } from '../../src/server/detection/stage2/redact';

describe('stage2 PII redaction', () => {
  it.each([
    ['url', 'Read https://example.com/path?q=1 now', 'Read [URL] now'],
    ['http url', 'Old link http://example.org/test.', 'Old link [URL]'],
    ['subreddit', 'Crosspost this to r/AskHistorians today', 'Crosspost this to [SUB] today'],
    [
      'short subreddit fragment',
      'The sentence was cut after r/h',
      'The sentence was cut after [SUB]',
    ],
    ['slash subreddit', 'I saw it in /r/changemyview yesterday', 'I saw it in [SUB] yesterday'],
    ['username', 'Thanks u/Helpful_User for the context', 'Thanks [USER] for the context'],
    [
      'short username fragment',
      'The sentence was cut after u/ab',
      'The sentence was cut after [USER]',
    ],
    ['slash username', 'Ask /u/name-with-dash about it', 'Ask [USER] about it'],
    ['email', 'Reach me at person.name+tag@example.co.uk', 'Reach me at [EMAIL]'],
    [
      'mixed',
      'u/SomeUser posted in r/TestSub and linked https://example.com from me@example.com',
      '[USER] posted in [SUB] and linked [URL] from [EMAIL]',
    ],
  ])('redacts %s', (_, input, expected) => {
    const output = redact(input);

    expect(output).toBe(expected);
    expect(output).not.toMatch(/\bhttps?:\/\//i);
    expect(output).not.toMatch(/(^|[^\w])\/?[ur]\//i);
    expect(output).not.toMatch(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/);
    expect(() => assertNoOutboundPii(output)).not.toThrow();
  });

  it('throws if a future redaction gap leaves outbound markers behind', () => {
    expect(() => assertNoOutboundPii('still has u/')).toThrow(
      'Redacted Stage 2 body still contains outbound PII markers',
    );
  });
});
