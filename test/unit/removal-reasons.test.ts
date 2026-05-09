import { describe, expect, it, vi } from 'vitest';

import {
  dismissRemovalReasonPrompt,
  getRemovalReasonPrompt,
  hasSuggestedReasons,
  installSuggestedRemovalReasons,
} from '../../src/server/actions/removalReasons';
import {
  SUGGESTED_REASONS,
  renderRemovalReasonMessage,
} from '../../src/server/copy/removal-reasons';

describe('removal reason templates', () => {
  it('defines the two suggested native removal reasons', () => {
    expect(SUGGESTED_REASONS).toEqual([
      {
        title: 'Suspected AI-generated content',
        message:
          'Your {kind} was removed because it shows characteristics ' +
          'of AI-generated text. If you wrote this yourself, please ' +
          'contact the mod team via modmail with context.',
      },
      {
        title: 'Low-effort content (AI-suspected)',
        message:
          'Your {kind} was removed for being low-effort. Posts and ' +
          'comments here should reflect personal thought and ' +
          'engagement, not AI-generated boilerplate.',
      },
    ]);
    expect(renderRemovalReasonMessage(SUGGESTED_REASONS[0].message, 'post')).toContain(
      'Your post was removed',
    );
  });

  it('prompts only when no suggested reasons exist and the prompt was not dismissed', async () => {
    const reddit = fakeReddit({ reasons: [] });
    await expect(
      getRemovalReasonPrompt({
        redis: fakeRedis(),
        reddit,
        subredditName: 'LighthouseLab',
      }),
    ).resolves.toEqual({ templates: SUGGESTED_REASONS });

    await expect(
      getRemovalReasonPrompt({
        redis: fakeRedis({ dismissed: '1' }),
        reddit,
        subredditName: 'LighthouseLab',
      }),
    ).resolves.toBeNull();

    await expect(
      getRemovalReasonPrompt({
        redis: fakeRedis(),
        reddit: fakeReddit({
          reasons: [{ id: 'ai', title: 'Suspected AI-generated content', message: 'Existing.' }],
        }),
        subredditName: 'LighthouseLab',
      }),
    ).resolves.toBeNull();
  });

  it('installs missing templates and writes an audit event', async () => {
    const redis = fakeRedis();
    const reddit = fakeReddit({ reasons: [] });

    const result = await installSuggestedRemovalReasons({
      redis,
      reddit,
      subredditName: 'LighthouseLab',
      actor: 'u/ModUser',
      now: 1234,
    });

    expect(result.installed.map((reason) => reason.title)).toEqual([
      'Suspected AI-generated content',
      'Low-effort content (AI-suspected)',
    ]);
    expect(reddit.addSubredditRemovalReason).toHaveBeenCalledTimes(2);
    expect(redis.zAdd).toHaveBeenCalledWith('lh:audit:LighthouseLab', {
      score: 1234,
      member: expect.stringContaining('"type":"REASON_INSTALLED"'),
    });
    expect(redis.zCard).toHaveBeenCalledWith('lh:audit:LighthouseLab');
  });

  it('does not reinstall existing suggested reasons', async () => {
    const redis = fakeRedis();
    const reddit = fakeReddit({
      reasons: SUGGESTED_REASONS.map((reason, index) => ({ id: `r${index}`, ...reason })),
    });

    const result = await installSuggestedRemovalReasons({
      redis,
      reddit,
      subredditName: 'LighthouseLab',
      actor: 'u/ModUser',
    });

    expect(result.installed).toEqual([]);
    expect(result.skipped).toEqual(SUGGESTED_REASONS.map((reason) => reason.title));
    expect(reddit.addSubredditRemovalReason).not.toHaveBeenCalled();
    expect(redis.zAdd).not.toHaveBeenCalled();
  });

  it('sets the not-now flag with a 90-day expiry', async () => {
    const redis = fakeRedis();
    await dismissRemovalReasonPrompt(redis, 'LighthouseLab', 500);

    expect(redis.set).toHaveBeenCalledWith('lh:removal_reasons_dismissed:LighthouseLab', '500', {
      expiration: new Date(500 + 90 * 24 * 60 * 60 * 1000),
    });
  });

  it('recognizes a suggested title case-insensitively', () => {
    expect(
      hasSuggestedReasons([
        { id: 'ai', title: ' suspected ai-generated content ', message: 'Existing.' },
      ]),
    ).toBe(true);
  });
});

function fakeRedis(options: { dismissed?: string } = {}) {
  return {
    get: vi.fn().mockResolvedValue(options.dismissed),
    set: vi.fn().mockResolvedValue('OK'),
    zAdd: vi.fn().mockResolvedValue(undefined),
    zCard: vi.fn().mockResolvedValue(1),
    zRemRangeByRank: vi.fn().mockResolvedValue(undefined),
  };
}

function fakeReddit(options: { reasons: Array<{ id: string; title: string; message: string }> }) {
  return {
    getSubredditRemovalReasons: vi.fn().mockResolvedValue(options.reasons),
    addSubredditRemovalReason: vi
      .fn()
      .mockImplementation((_subredditName: string, reason) =>
        Promise.resolve(`new-${String(reason.title).slice(0, 3).toLowerCase()}`),
      ),
  };
}
