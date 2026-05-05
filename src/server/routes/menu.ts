import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, reddit } from '@devvit/web/server';
import { createPost } from '../core/post';
import liveTestRecords from '../liveTest/records.json';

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

menu.post('/seed-live-test', async (c) => {
  const subredditName = context.subredditName;
  if (!subredditName) {
    return c.json<UiResponse>(
      {
        showToast: 'Could not find subreddit context.',
      },
      400,
    );
  }

  try {
    let created = 0;
    for (const record of liveTestRecords) {
      await reddit.submitPost({
        subredditName,
        title: record.title,
        text: record.body,
        sendreplies: false,
        runAs: 'APP',
      });
      created += 1;
    }

    return c.json<UiResponse>(
      {
        showToast: `Seeded ${created} Lighthouse live-test posts.`,
      },
      200,
    );
  } catch (error) {
    console.error(`Error seeding live-test posts: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to seed live-test posts.',
      },
      400,
    );
  }
});
