import { Hono } from 'hono';
import type { MenuItemRequest } from '@devvit/web/shared';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis, reddit, settings as devvitSettings } from '@devvit/web/server';
import { createDashboardPost, createPanelPost } from '../core/post';
import { AuthorizationError, requireCurrentModerator } from '../auth/moderator';
import { openDashboardFromMenu, openInspectionFromMenu } from '../menu/actions';
import { apiKeyForSettings, providerForSetting } from '../settings';
import { keys } from '../storage/keys';
import liveTestRecords from '../liveTest/records.json';
import type { LighthouseSettingsValues } from '../settings';
import { runNightlyCalibration } from './scheduler';

export const menu = new Hono();

menu.post('/create-dashboard', async (c) => {
  try {
    await requireCurrentModerator();

    const subredditName = context.subredditName;
    const dashboardKey = subredditName ? keys.dashboardPost(subredditName) : undefined;
    const existingPostId = dashboardKey ? await redis.get(dashboardKey) : undefined;
    const result = await openDashboardFromMenu({
      subredditName,
      existingPostId: existingPostId ?? undefined,
      postExists: postExists,
      createDashboardPost,
      saveDashboardPostId: async (postId) => {
        if (dashboardKey) {
          await redis.set(dashboardKey, postId);
        }
      },
    });

    if (!result.ok) {
      return c.json<UiResponse>({ showToast: result.toast }, 400);
    }

    return c.json<UiResponse>(
      {
        navigateTo: result.navigateTo,
      },
      200,
    );
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<UiResponse>({ showToast: error.message }, 403);
    }

    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create dashboard' }, 400);
  }
});

menu.post('/inspect', async (c) => {
  try {
    await requireCurrentModerator();

    const subredditName = context.subredditName;
    const body = (await c.req.json().catch(() => null)) as Partial<MenuItemRequest> | null;
    const result = await openInspectionFromMenu(subredditName, body, (target) =>
      createPanelPost(target.targetId, target.targetKind),
    );

    if (!result.ok) {
      return c.json<UiResponse>({ showToast: result.toast }, 400);
    }

    return c.json<UiResponse>(
      {
        navigateTo: result.navigateTo,
      },
      200,
    );
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<UiResponse>({ showToast: error.message }, 403);
    }

    console.error(`Error creating inspection post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to open inspection panel.' }, 400);
  }
});

menu.post('/test-connection', async (c) => {
  try {
    await requireCurrentModerator();
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<UiResponse>({ showToast: error.message }, 403);
    }

    throw error;
  }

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

menu.post('/recompute-threshold', async (c) => {
  try {
    await requireCurrentModerator();
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<UiResponse>({ showToast: error.message }, 403);
    }

    throw error;
  }

  const subredditName = context.subredditName;
  if (!subredditName) {
    return c.json<UiResponse>(
      {
        showToast: 'Could not find subreddit context.',
      },
      400,
    );
  }

  const stored = await runNightlyCalibration(subredditName);
  const recommendation = stored.recommendation;
  const summary =
    recommendation.recommended === null
      ? `No recommendation yet (${recommendation.evidenceCount}/30 feedback updates).`
      : `Recommendation ready: ${recommendation.recommended.toFixed(2)} (${recommendation.reason}).`;

  return c.json<UiResponse>(
    {
      showToast: {
        text: summary,
        appearance: 'success',
      },
    },
    200,
  );
});

menu.post('/seed-live-test', async (c) => {
  try {
    await requireCurrentModerator();
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<UiResponse>({ showToast: error.message }, 403);
    }

    throw error;
  }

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

async function postExists(postId: string): Promise<boolean> {
  try {
    await reddit.getPostById(postId as `t3_${string}`);
    return true;
  } catch {
    return false;
  }
}
