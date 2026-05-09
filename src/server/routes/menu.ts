import { Hono } from 'hono';
import type { MenuItemRequest } from '@devvit/web/shared';
import type { UiResponse } from '@devvit/web/shared';
import { context, redis, reddit, settings as devvitSettings } from '@devvit/web/server';
import { createDashboardPost, createPanelPost } from '../core/post';
import { AuthorizationError, requireCurrentModerator } from '../auth/moderator';
import { recordDashboardVerdict } from '../dashboard/metrics';
import { DASHBOARD_SEED_COMMENTS, DASHBOARD_SEED_POSTS } from '../dashboard/seedContent';
import { score } from '../detection/stage1/pipeline';
import { openDashboardFromMenu, openInspectionFromMenu } from '../menu/actions';
import { installSuggestedRemovalReasons } from '../actions/removalReasons';
import { apiKeyForSettings, providerForSetting } from '../settings';
import { runWeeklyDigest } from '../scheduler/weeklyDigest';
import { getEffectiveSettings } from '../settings/effective';
import { keys } from '../storage/keys';
import { putVerdict } from '../storage/verdicts';
import { seedValidationFeedback } from '../validation/feedbackSeed';
import type { VerdictRecord } from '../storage/verdicts';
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

menu.post('/install-removal-reasons', async (c) => {
  try {
    const moderator = await requireCurrentModerator();
    const subredditName = context.subredditName;
    if (!subredditName) {
      return c.json<UiResponse>({ showToast: 'Could not find subreddit context.' }, 400);
    }

    const result = await installSuggestedRemovalReasons({
      redis,
      reddit,
      subredditName,
      actor: `u/${moderator.username}`,
    });
    const text =
      result.installed.length > 0
        ? `Installed ${result.installed.length} Lighthouse removal reason${result.installed.length === 1 ? '' : 's'}.`
        : 'Lighthouse removal reasons are already installed.';

    return c.json<UiResponse>({ showToast: { text, appearance: 'success' } }, 200);
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<UiResponse>({ showToast: error.message }, 403);
    }

    return c.json<UiResponse>(
      { showToast: `Could not install removal reasons: ${safeErrorMessage(error)}` },
      400,
    );
  }
});

menu.post('/send-weekly-digest', async (c) => {
  try {
    const moderator = await requireCurrentModerator();
    const subredditName = context.subredditName;
    const subredditId = context.subredditId;
    if (!subredditName || !subredditId) {
      return c.json<UiResponse>({ showToast: 'Could not find subreddit context.' }, 400);
    }

    const result = await runWeeklyDigest({
      redis,
      reddit,
      settings: devvitSettings,
      subredditName,
      subredditId,
      actor: `u/${moderator.username}`,
    });

    if (result.status === 'sent') {
      return c.json<UiResponse>(
        {
          showToast: {
            text: 'Weekly digest sent to modmail.',
            appearance: 'success',
          },
        },
        200,
      );
    }

    const text =
      result.reason === 'disabled'
        ? 'Weekly digest is disabled in settings.'
        : 'Weekly digest was already sent recently.';

    return c.json<UiResponse>({ showToast: { text, appearance: 'neutral' } }, 200);
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<UiResponse>({ showToast: error.message }, 403);
    }

    return c.json<UiResponse>(
      { showToast: `Could not send weekly digest: ${safeErrorMessage(error)}` },
      400,
    );
  }
});

menu.post('/seed-feedback', async (c) => {
  try {
    const moderator = await requireCurrentModerator();
    const subredditName = context.subredditName;
    if (!subredditName) {
      return c.json<UiResponse>({ showToast: 'Could not find subreddit context.' }, 400);
    }

    const cfg = await getEffectiveSettings(redis, devvitSettings, subredditName);
    const summary = await seedValidationFeedback(redis, subredditName, {
      flagThreshold: cfg.flagThreshold,
      moderator: moderator.username,
    });

    return c.json<UiResponse>(
      {
        showToast: {
          text: `Seeded ${summary.feedbackEvents} feedback events and ${summary.posteriorUpdates} posterior updates.`,
          appearance: 'success',
        },
      },
      200,
    );
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<UiResponse>({ showToast: error.message }, 403);
    }

    return c.json<UiResponse>(
      { showToast: `Could not seed feedback: ${safeErrorMessage(error)}` },
      400,
    );
  }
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

menu.post('/seed-dashboard-content', async (c) => {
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
    const cfg = await getEffectiveSettings(redis, devvitSettings, subredditName);
    const postIds: string[] = [];

    for (const [index, seed] of DASHBOARD_SEED_POSTS.entries()) {
      const post = await reddit.submitPost({
        subredditName,
        title: `[LH:dashboard:${index + 1}] ${seed.title}`,
        text: seed.body,
        sendreplies: false,
        runAs: 'APP',
      });
      postIds.push(post.id);
      await scoreSubmittedSeed({
        subredditName,
        flagThreshold: cfg.flagThreshold,
        contentId: post.id,
        kind: 'post',
        text: `${seed.title}\n\n${seed.body}`,
      });
    }

    let commentCount = 0;
    for (const [index, seed] of DASHBOARD_SEED_COMMENTS.entries()) {
      const parentId = postIds[index % postIds.length];
      if (!parentId) {
        continue;
      }

      const comment = await reddit.submitComment({
        id: parentId as `t3_${string}`,
        text: seed.body,
        runAs: 'APP',
      });
      await scoreSubmittedSeed({
        subredditName,
        flagThreshold: cfg.flagThreshold,
        contentId: comment.id,
        kind: 'comment',
        text: seed.body,
      });
      commentCount += 1;
    }

    return c.json<UiResponse>(
      {
        showToast: `Seeded ${postIds.length} posts and ${commentCount} comments.`,
      },
      200,
    );
  } catch (error) {
    console.error(`Error seeding dashboard content: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: 'Failed to seed dashboard content.',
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

async function scoreSubmittedSeed(input: {
  subredditName: string;
  flagThreshold: number;
  contentId: string;
  kind: 'post' | 'comment';
  text: string;
}): Promise<void> {
  const verdict = await score(input.text, {
    redis,
    settings: devvitSettings,
    subredditName: input.subredditName,
    kind: input.kind,
  });

  const record: VerdictRecord = {
    contentId: input.contentId,
    authorId: 'lighthouse-lh',
    authorName: 'lighthouse-lh',
    pAi: verdict.pAi,
    stage: verdict.stage,
    scoreStage1: verdict.pStage1,
    scoreStage2: verdict.pStage2,
    routingReason: verdict.routingReason,
    evidence: verdict.evidence,
    weightsVersion: verdict.weightsVersion,
    promptVersion: verdict.promptVersion,
    model: verdict.model,
    costUsd: verdict.costUsd,
    ts: Date.now(),
    features: verdict.featureScores,
  };

  await putVerdict(redis, record);
  await recordDashboardVerdict(redis, input.subredditName, record, input.flagThreshold);
}
