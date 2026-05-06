import { Hono } from 'hono';
import type { MenuItemRequest } from '@devvit/web/shared';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis, reddit, settings as devvitSettings } from '@devvit/web/server';
import { createDashboardPost, createPanelPost } from '../core/post';
import { apiKeyForSettings, providerForSetting } from '../settings';
import { keys } from '../storage/keys';
import liveTestRecords from '../liveTest/records.json';
import { targetKindFromId } from '../ui/customPost';
import type { LighthouseSettingsValues } from '../settings';

export const menu = new Hono();

menu.post('/create-dashboard', async (c) => {
  try {
    const subredditName = context.subredditName;
    if (!subredditName) {
      return c.json<UiResponse>({ showToast: 'Could not find subreddit context.' }, 400);
    }

    const dashboardKey = keys.dashboardPost(subredditName);
    const existingPostId = await redis.get(dashboardKey);
    if (existingPostId) {
      return c.json<UiResponse>(
        {
          navigateTo: redditPostUrl(subredditName, existingPostId),
        },
        200,
      );
    }

    const post = await createDashboardPost();
    await redis.set(dashboardKey, post.id);

    return c.json<UiResponse>(
      {
        navigateTo: redditPostUrl(subredditName, post.id),
      },
      200,
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create dashboard' }, 400);
  }
});

menu.post('/inspect', async (c) => {
  const subredditName = context.subredditName;
  const body = (await c.req.json().catch(() => null)) as Partial<MenuItemRequest> | null;
  const targetId = typeof body?.targetId === 'string' ? body.targetId : undefined;

  if (!subredditName || !targetId) {
    return c.json<UiResponse>({ showToast: 'Could not find the selected item.' }, 400);
  }

  try {
    const post = await createPanelPost(targetId, targetKindFromId(targetId));

    return c.json<UiResponse>(
      {
        navigateTo: redditPostUrl(subredditName, post.id),
      },
      200,
    );
  } catch (error) {
    console.error(`Error creating inspection post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to open inspection panel.' }, 400);
  }
});

menu.post('/test-connection', async (c) => {
  const allSettings = await devvitSettings.getAll<LighthouseSettingsValues>();
  const apiKey = apiKeyForSettings(allSettings);
  const provider = providerForSetting(allSettings.llmProvider);

  if (!apiKey) {
    return c.json<UiResponse>(
      {
        showToast: {
          text: 'Add the LLM API key before testing the connection.',
          appearance: 'neutral',
        },
      },
      400,
    );
  }

  const started = performance.now();
  try {
    await provider.call(
      {
        prompt: 'Return {"ok":true}.',
        maxTokens: 8,
        temperature: 0,
        timeoutMs: 5_000,
        thinkingBudget: 0,
      },
      apiKey,
    );
    const latencyMs = Math.round(performance.now() - started);

    return c.json<UiResponse>(
      {
        showToast: {
          text: `Connected to ${provider.model ?? provider.id}. Latency: ${latencyMs} ms.`,
          appearance: 'success',
        },
      },
      200,
    );
  } catch (error) {
    return c.json<UiResponse>(
      {
        showToast: {
          text: `Connection failed: ${safeErrorMessage(error)}`,
          appearance: 'neutral',
        },
      },
      400,
    );
  }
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

function safeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/AIza[0-9A-Za-z_-]+/g, '[redacted]').slice(0, 160);
}

function redditPostUrl(subredditName: string, postId: string): string {
  return `https://reddit.com/r/${subredditName}/comments/${postId.replace(/^t3_/, '')}`;
}
