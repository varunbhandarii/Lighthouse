import { context, reddit } from '@devvit/web/server';
import { dashboardPostData, panelPostData } from '../ui/customPost';
import type { LighthouseTargetKind } from '../ui/customPost';

export const createPost = async () => {
  return await createDashboardPost();
};

export const createDashboardPost = async () => {
  return await reddit.submitCustomPost({
    title: 'Lighthouse Dashboard',
    entry: 'lighthouse',
    postData: dashboardPostData(),
    textFallback: {
      text: 'Lighthouse dashboard custom post.',
    },
    sendreplies: false,
    runAs: 'APP',
    subredditName: context.subredditName,
  });
};

export const createPanelPost = async (targetId: string, targetKind: LighthouseTargetKind) => {
  return await reddit.submitCustomPost({
    title: `Lighthouse review: ${targetId}`,
    entry: 'lighthouse',
    postData: panelPostData(targetId, targetKind),
    textFallback: {
      text: `Lighthouse evidence panel for ${targetId}.`,
    },
    sendreplies: false,
    runAs: 'APP',
    subredditName: context.subredditName,
  });
};
