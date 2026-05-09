import { describe, expect, it, vi } from 'vitest';

import { buildAutoModNote, maybeCreateAutoModNote } from '../../src/server/actions/autoModNotes';

import type { VerdictRecord } from '../../src/server/storage/verdicts';

const verdict: VerdictRecord = {
  contentId: 't3_highconfidence',
  authorId: 't2_author',
  authorName: 'test_author',
  pAi: 0.97,
  stage: 'STAGE_1',
  scoreStage1: 0.97,
  evidence: [],
  weightsVersion: 'w1.0',
  ts: 1,
};

describe('auto mod notes', () => {
  it('adds a native mod note and audit entry for high-confidence verdicts', async () => {
    const redis = fakeRedis();
    const reddit = fakeReddit();

    const result = await maybeCreateAutoModNote({
      redis,
      reddit,
      subredditName: 'LighthouseLab',
      verdict,
      threshold: 0.95,
      calibrationVersion: 'v2',
      now: 1000,
    });

    expect(result.status).toBe('created');
    expect(redis.set).toHaveBeenCalledWith('lh:auto_modnote:t3_highconfidence', '1000', {
      nx: true,
      expiration: new Date(1000 + 90 * 24 * 60 * 60 * 1000),
    });
    expect(reddit.addModNote).toHaveBeenCalledWith({
      subreddit: 'LighthouseLab',
      user: 'test_author',
      label: 'BOT_BAN',
      note: 'Lighthouse: p(AI)=0.97 on t3_highconfidence (cal v2, model stage1-only)',
      redditId: 't3_highconfidence',
    });
    expect(redis.zAdd).toHaveBeenCalledWith('lh:audit:LighthouseLab', {
      score: 1000,
      member: expect.stringContaining('"type":"AUTO_MOD_NOTE"'),
    });
    expect(redis.zCard).toHaveBeenCalledWith('lh:audit:LighthouseLab');
  });

  it('does not add duplicates when the idempotency key already exists', async () => {
    const redis = fakeRedis({ claimed: false });
    const reddit = fakeReddit();

    const result = await maybeCreateAutoModNote({
      redis,
      reddit,
      subredditName: 'LighthouseLab',
      verdict,
      threshold: 0.95,
    });

    expect(result).toEqual({ status: 'skipped', reason: 'duplicate' });
    expect(reddit.addModNote).not.toHaveBeenCalled();
    expect(redis.zAdd).not.toHaveBeenCalled();
  });

  it('treats a threshold of 1.0 as disabled', async () => {
    const redis = fakeRedis();
    const reddit = fakeReddit();

    const result = await maybeCreateAutoModNote({
      redis,
      reddit,
      subredditName: 'LighthouseLab',
      verdict: { ...verdict, pAi: 1 },
      threshold: 1,
    });

    expect(result).toEqual({ status: 'skipped', reason: 'disabled' });
    expect(redis.set).not.toHaveBeenCalled();
    expect(reddit.addModNote).not.toHaveBeenCalled();
  });

  it('removes the idempotency key when Reddit note creation fails', async () => {
    const redis = fakeRedis();
    const reddit = fakeReddit({ fail: true });

    await expect(
      maybeCreateAutoModNote({
        redis,
        reddit,
        subredditName: 'LighthouseLab',
        verdict,
        threshold: 0.95,
      }),
    ).rejects.toThrow('reddit unavailable');

    expect(redis.del).toHaveBeenCalledWith('lh:auto_modnote:t3_highconfidence');
  });

  it('formats the auto note without declaring the user is AI', () => {
    expect(buildAutoModNote(verdict, 'v1')).toBe(
      'Lighthouse: p(AI)=0.97 on t3_highconfidence (cal v1, model stage1-only)',
    );
    expect(buildAutoModNote(verdict, 'v1')).not.toContain('user is AI');
  });
});

function fakeRedis(options: { claimed?: boolean } = {}) {
  return {
    set: vi.fn().mockResolvedValue(options.claimed === false ? '' : 'OK'),
    del: vi.fn().mockResolvedValue(1),
    zAdd: vi.fn().mockResolvedValue(undefined),
    zCard: vi.fn().mockResolvedValue(1),
    zRemRangeByRank: vi.fn().mockResolvedValue(undefined),
  };
}

function fakeReddit(options: { fail?: boolean } = {}) {
  return {
    addModNote: vi
      .fn()
      .mockImplementation(() =>
        options.fail ? Promise.reject(new Error('reddit unavailable')) : Promise.resolve({}),
      ),
  };
}
