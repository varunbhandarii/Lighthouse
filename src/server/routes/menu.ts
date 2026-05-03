import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createPost } from '../core/post';

export const menu = new Hono();

menu.post('/create-dashboard', async (c) => {
  try {
    const post = await createPost();

    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200,
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to create post',
      },
      400,
    );
  }
});

menu.post('/inspect', (c) => {
  const subredditName = context.subredditName ?? 'this subreddit';

  return c.json<UiResponse>(
    {
      showToast: `Lighthouse inspection is scaffolded for ${subredditName}.`,
    },
    200,
  );
});
