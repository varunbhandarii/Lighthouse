import { describe, expect, it, vi } from 'vitest';
import {
  inspectionTargetFromMenuRequest,
  isInspectableThingId,
  openDashboardFromMenu,
  openInspectionFromMenu,
  redditPostUrl,
} from '../../src/server/menu/actions';

describe('menu actions', () => {
  it('accepts post and comment targets from the inspect menu', () => {
    expect(inspectionTargetFromMenuRequest({ location: 'post', targetId: 't3_post' })).toEqual({
      targetId: 't3_post',
      targetKind: 'post',
    });
    expect(
      inspectionTargetFromMenuRequest({ location: 'comment', targetId: 't1_comment' }),
    ).toEqual({
      targetId: 't1_comment',
      targetKind: 'comment',
    });
  });

  it('rejects subreddit and mismatched targets for inspection', () => {
    expect(isInspectableThingId('t5_subreddit')).toBe(false);
    expect(
      inspectionTargetFromMenuRequest({ location: 'post', targetId: 't1_comment' }),
    ).toBeNull();
    expect(
      inspectionTargetFromMenuRequest({ location: 'comment', targetId: 't3_post' }),
    ).toBeNull();
    expect(inspectionTargetFromMenuRequest({ targetId: 'not-a-thing' })).toBeNull();
  });

  it('creates an inspection post that points at the selected item', async () => {
    const createPanelPost = vi.fn(async () => ({ id: 't3_panel' }));

    const result = await openInspectionFromMenu(
      'LighthouseLab',
      { location: 'comment', targetId: 't1_comment' },
      createPanelPost,
    );

    expect(result).toMatchObject({
      ok: true,
      navigateTo: 'https://www.reddit.com/r/LighthouseLab/comments/panel',
    });
    expect(createPanelPost).toHaveBeenCalledWith({
      targetId: 't1_comment',
      targetKind: 'comment',
    });
  });

  it('reuses an existing dashboard post when the stored post still exists', async () => {
    const createDashboardPost = vi.fn(async () => ({ id: 't3_new' }));
    const saveDashboardPostId = vi.fn();

    const result = await openDashboardFromMenu({
      subredditName: 'LighthouseLab',
      existingPostId: 't3_existing',
      postExists: async () => true,
      createDashboardPost,
      saveDashboardPostId,
    });

    expect(result).toEqual({
      ok: true,
      postId: 't3_existing',
      reused: true,
      navigateTo: 'https://www.reddit.com/r/LighthouseLab/comments/existing',
    });
    expect(createDashboardPost).not.toHaveBeenCalled();
    expect(saveDashboardPostId).not.toHaveBeenCalled();
  });

  it('creates and stores a dashboard post when the stored post is stale', async () => {
    const saveDashboardPostId = vi.fn();

    const result = await openDashboardFromMenu({
      subredditName: 'LighthouseLab',
      existingPostId: 't3_deleted',
      postExists: async () => false,
      createDashboardPost: async () => ({ id: 't3_new' }),
      saveDashboardPostId,
    });

    expect(result).toEqual({
      ok: true,
      postId: 't3_new',
      reused: false,
      navigateTo: 'https://www.reddit.com/r/LighthouseLab/comments/new',
    });
    expect(saveDashboardPostId).toHaveBeenCalledWith('t3_new');
  });

  it('builds stable reddit post urls', () => {
    expect(redditPostUrl('LighthouseLab', 't3_abc123')).toBe(
      'https://www.reddit.com/r/LighthouseLab/comments/abc123',
    );
  });
});
