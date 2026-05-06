import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, reddit, settings as devvitSettings } from '@devvit/web/server';
import { createPost } from '../core/post';
import { apiKeyForSettings, providerForSetting } from '../settings';
import liveTestRecords from '../liveTest/records.json';
import type { LighthouseSettingsValues } from '../settings';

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
