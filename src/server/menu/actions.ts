import { targetKindFromId } from '../ui/customPost';
import type { LighthouseTargetKind } from '../ui/customPost';

export interface MenuTarget {
  targetId: string;
  targetKind: LighthouseTargetKind;
}

export interface MenuRequestLike {
  location?: unknown;
  targetId?: unknown;
}

export interface DashboardMenuDeps<TPost extends { id: string }> {
  subredditName: string | undefined;
  existingPostId: string | undefined;
  postExists: (postId: string) => Promise<boolean>;
  createDashboardPost: () => Promise<TPost>;
  saveDashboardPostId: (postId: string) => Promise<void>;
}

export type DashboardMenuResult =
  | { ok: true; postId: string; reused: boolean; navigateTo: string }
  | { ok: false; toast: string };

export type InspectMenuResult<TPost extends { id: string }> =
  | { ok: true; target: MenuTarget; post: TPost; navigateTo: string }
  | { ok: false; toast: string };

export async function openDashboardFromMenu<TPost extends { id: string }>(
  deps: DashboardMenuDeps<TPost>,
): Promise<DashboardMenuResult> {
  if (!deps.subredditName) {
    return { ok: false, toast: 'Could not find subreddit context.' };
  }

  if (deps.existingPostId && (await deps.postExists(deps.existingPostId))) {
    return {
      ok: true,
      postId: deps.existingPostId,
      reused: true,
      navigateTo: redditPostUrl(deps.subredditName, deps.existingPostId),
    };
  }

  const post = await deps.createDashboardPost();
  await deps.saveDashboardPostId(post.id);

  return {
    ok: true,
    postId: post.id,
    reused: false,
    navigateTo: redditPostUrl(deps.subredditName, post.id),
  };
}

export async function openInspectionFromMenu<TPost extends { id: string }>(
  subredditName: string | undefined,
  body: MenuRequestLike | null,
  createPanelPost: (target: MenuTarget) => Promise<TPost>,
): Promise<InspectMenuResult<TPost>> {
  if (!subredditName) {
    return { ok: false, toast: 'Could not find subreddit context.' };
  }

  const target = inspectionTargetFromMenuRequest(body);
  if (!target) {
    return { ok: false, toast: 'Could not find the selected post or comment.' };
  }

  const post = await createPanelPost(target);
  return {
    ok: true,
    target,
    post,
    navigateTo: redditPostUrl(subredditName, post.id),
  };
}

export function inspectionTargetFromMenuRequest(body: MenuRequestLike | null): MenuTarget | null {
  if (!body || typeof body.targetId !== 'string') {
    return null;
  }

  if (!isInspectableThingId(body.targetId)) {
    return null;
  }

  const targetKind = targetKindFromId(body.targetId);
  if (body.location === 'post' && targetKind !== 'post') {
    return null;
  }
  if (body.location === 'comment' && targetKind !== 'comment') {
    return null;
  }

  return { targetId: body.targetId, targetKind };
}

export function isInspectableThingId(targetId: string): boolean {
  return targetId.startsWith('t1_') || targetId.startsWith('t3_');
}

export function redditPostUrl(subredditName: string, postId: string): string {
  return `https://www.reddit.com/r/${subredditName}/comments/${postId.replace(/^t3_/, '')}`;
}
