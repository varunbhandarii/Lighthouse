import { describe, expect, it } from 'vitest';
import {
  deriveRouteFromPostData,
  dashboardPostData,
  panelPostData,
  targetKindFromId,
} from '../../src/server/ui/customPost';

describe('custom post routing', () => {
  it('routes dashboard metadata to the dashboard surface', () => {
    expect(deriveRouteFromPostData(dashboardPostData())).toEqual({ kind: 'dashboard' });
  });

  it('routes panel metadata to the evidence panel surface', () => {
    expect(deriveRouteFromPostData(panelPostData('t1_comment', 'comment'))).toEqual({
      kind: 'panel',
      targetId: 't1_comment',
      targetKind: 'comment',
    });
  });

  it('falls back safely for missing metadata', () => {
    expect(deriveRouteFromPostData(undefined)).toEqual({ kind: 'dashboard' });
  });

  it('derives target kind from reddit thing ids', () => {
    expect(targetKindFromId('t1_comment')).toBe('comment');
    expect(targetKindFromId('t3_post')).toBe('post');
  });
});
