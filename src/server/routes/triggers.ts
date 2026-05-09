import { Hono } from 'hono';
import type { OnAppInstallRequest, TriggerResponse } from '@devvit/web/shared';
import { context, redis } from '@devvit/web/server';
import { reddit } from '@devvit/web/server';
import { createPost } from '../core/post';
import { welcomeModmailBody } from '../copy/welcome';
import { bootstrapStage1Weights } from '../detection/stage1/weights';
import { handleAppUpgrade } from '../triggers/appUpgrade';
import { handleCommentSubmit } from '../triggers/commentSubmit';
import { handlePostSubmit } from '../triggers/postSubmit';
import { ensureNightlyCalibrationSchedule, ensureWeeklyDigestSchedule } from './scheduler';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const post = await createPost();
    const input = await c.req.json<OnAppInstallRequest>();
    await bootstrapWeightsForCurrentSubreddit('install');
    await ensureNightlyCalibrationSchedule();
    await ensureWeeklyDigestSchedule();
    await sendWelcomeModmail();

    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: `Post created in subreddit ${context.subredditName} with id ${post.id} (trigger: ${input.type})`,
      },
      200,
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<TriggerResponse>(
      {
        status: 'error',
        message: 'Failed to create post',
      },
      400,
    );
  }
});

triggers.post('/on-app-upgrade', async (c) => {
  const input = await c.req.json<unknown>();
  handleAppUpgrade(input);
  await bootstrapWeightsForCurrentSubreddit('upgrade');
  await ensureNightlyCalibrationSchedule();
  await ensureWeeklyDigestSchedule();

  return c.json<TriggerResponse>(
    {
      status: 'success',
      message: 'Lighthouse AppUpgrade scaffold handled.',
    },
    200,
  );
});

async function bootstrapWeightsForCurrentSubreddit(trigger: 'install' | 'upgrade'): Promise<void> {
  const subredditName = context.subredditName;
  if (!subredditName) {
    console.warn('[Lighthouse] Stage1 weights bootstrap skipped: subreddit missing');
    return;
  }

  await bootstrapStage1Weights(redis, subredditName);
  console.log(
    '[Lighthouse] Stage1 weights bootstrapped',
    JSON.stringify({ subredditName, trigger }),
  );
}

async function sendWelcomeModmail(): Promise<void> {
  const subredditName = context.subredditName;
  const subredditId = context.subredditId;
  if (!subredditName || !subredditId) {
    console.warn('[Lighthouse] Welcome modmail skipped: subreddit context missing');
    return;
  }

  try {
    await reddit.modMail.createModInboxConversation({
      subredditId,
      subject: 'Welcome to Lighthouse',
      bodyMarkdown: welcomeModmailBody(subredditName),
    });
    console.log('[Lighthouse] Welcome modmail sent', JSON.stringify({ subredditName }));
  } catch (error) {
    console.warn('[Lighthouse] Welcome modmail failed', safeErrorMessage(error));
  }
}

function safeErrorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 200);
}

triggers.post('/on-post-submit', async (c) => {
  const input = await c.req.json<unknown>();
  await handlePostSubmit(input);

  return c.json<TriggerResponse>(
    {
      status: 'success',
      message: 'Lighthouse PostSubmit scaffold handled.',
    },
    200,
  );
});

triggers.post('/on-comment-submit', async (c) => {
  const input = await c.req.json<unknown>();
  await handleCommentSubmit(input);

  return c.json<TriggerResponse>(
    {
      status: 'success',
      message: 'Lighthouse CommentSubmit scaffold handled.',
    },
    200,
  );
});
