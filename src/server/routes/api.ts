import { Hono } from 'hono';
import { context, redis, reddit, settings } from '@devvit/web/server';
import { score } from '../detection/stage1/pipeline';
import { deriveRouteFromPostData, targetKindFromId } from '../ui/customPost';
import { getVerdict, putVerdict } from '../storage/verdicts';
import {
  AuthorizationError,
  getCurrentModerator,
  requireCurrentModerator,
} from '../auth/moderator';
import { keys } from '../storage/keys';
import {
  buildFeedbackEntry,
  buildRemovalModNote,
  buildUserModNote,
  defaultRemovalReasonId,
  feedbackSeenField,
  isModeratorFeedback,
  isThingId,
  normalizeRemovalReasons,
} from '../actions/panelActions';
import {
  betaUpperBound95,
  bumpPosteriorsForFeedback,
  thresholdKey,
} from '../calibration/posterior';
import {
  applyRecommendation,
  dismissRecommendation,
  getStoredRecommendation,
  isRecommendationDismissed,
  saveStoredRecommendation,
  undoRecommendationApplication,
} from '../calibration/storedRecommendation';
import { shouldShowRecommendation } from '../calibration/recommend';
import { getEffectiveSettings } from '../settings/effective';
import type {
  DashboardActionResponse,
  DashboardRecommendationView,
  DashboardResponse,
  DecrementResponse,
  IncrementResponse,
  InitResponse,
  LighthouseInitResponse,
  PanelActionResponse,
  RemovalReasonsResponse,
  VerdictResponse,
  VerdictView,
} from '../../shared/api';
import type { VerdictRecord } from '../storage/verdicts';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

api.get('/init', async (c) => {
  const { postId } = context;

  if (!postId) {
    console.error('API Init Error: postId not found in devvit context');
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required but missing from context',
      },
      400,
    );
  }

  try {
    const [count, username] = await Promise.all([redis.get('count'), reddit.getCurrentUsername()]);

    return c.json<InitResponse>({
      type: 'init',
      postId: postId,
      count: count ? parseInt(count) : 0,
      username: username ?? 'anonymous',
    });
  } catch (error) {
    console.error(`API Init Error for post ${postId}:`, error);
    let errorMessage = 'Unknown error during initialization';
    if (error instanceof Error) {
      errorMessage = `Initialization failed: ${error.message}`;
    }
    return c.json<ErrorResponse>({ status: 'error', message: errorMessage }, 400);
  }
});

api.post('/increment', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400,
    );
  }

  const count = await redis.incrBy('count', 1);
  return c.json<IncrementResponse>({
    count,
    postId,
    type: 'increment',
  });
});

api.post('/decrement', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400,
    );
  }

  const count = await redis.incrBy('count', -1);
  return c.json<DecrementResponse>({
    count,
    postId,
    type: 'decrement',
  });
});

api.get('/lighthouse/init', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<LighthouseInitResponse>(
      { status: 'error', message: 'Custom post context is missing.' },
      400,
    );
  }

  try {
    const post = await reddit.getPostById(postId);
    const route = deriveRouteFromPostData(await post.getPostData());

    return c.json<LighthouseInitResponse>({
      status: 'ok',
      postId,
      route,
    });
  } catch (error) {
    return c.json<LighthouseInitResponse>(
      {
        status: 'error',
        message: safeMessage(error, 'Could not read custom post metadata.'),
      },
      400,
    );
  }
});

api.get('/lighthouse/dashboard', async (c) => {
  try {
    await requireCurrentModerator();

    const subredditName = requireSubredditName();
    const cfg = await getEffectiveSettings(redis, settings, subredditName);
    const stored = await getStoredRecommendation(redis, subredditName);
    const recommendation = stored
      ? await toDashboardRecommendation(subredditName, stored, cfg.flagThreshold)
      : null;

    return c.json<DashboardResponse>({
      status: 'ok',
      subredditName,
      activeThreshold: cfg.flagThreshold,
      recommendation,
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<DashboardResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<DashboardResponse>(
      { status: 'error', message: safeMessage(error, 'Could not load dashboard data.') },
      400,
    );
  }
});

api.post('/lighthouse/dashboard/recommendation/apply', async (c) => {
  try {
    const moderator = await requireCurrentModerator();
    const subredditName = requireSubredditName();
    const stored = await getStoredRecommendation(redis, subredditName);
    if (!stored || !shouldShowRecommendation(stored.recommendation)) {
      return c.json<DashboardActionResponse>(
        { status: 'error', message: 'No threshold change is currently recommended.' },
        400,
      );
    }

    const now = Date.now();
    const applied = await applyRecommendation(
      redis,
      subredditName,
      stored.recommendation,
      `u/${moderator.username}`,
      now,
    );
    const updated = {
      ...stored,
      manuallyApplied: {
        from: applied.from,
        to: applied.to,
        appliedAt: now,
        moderator: moderator.username,
      },
    };
    await saveStoredRecommendation(redis, subredditName, updated);
    await dismissRecommendation(redis, subredditName, stored.recommendation, now);

    return c.json<DashboardActionResponse>({
      status: 'ok',
      message: `Flag threshold updated to ${applied.to.toFixed(2)}.`,
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<DashboardActionResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<DashboardActionResponse>(
      { status: 'error', message: safeMessage(error, 'Could not apply recommendation.') },
      400,
    );
  }
});

api.post('/lighthouse/dashboard/recommendation/dismiss', async (c) => {
  try {
    await requireCurrentModerator();

    const subredditName = requireSubredditName();
    const stored = await getStoredRecommendation(redis, subredditName);
    if (stored) {
      await dismissRecommendation(redis, subredditName, stored.recommendation);
    }

    return c.json<DashboardActionResponse>({
      status: 'ok',
      message: 'Recommendation hidden for 24 hours.',
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<DashboardActionResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<DashboardActionResponse>(
      { status: 'error', message: safeMessage(error, 'Could not dismiss recommendation.') },
      400,
    );
  }
});

api.post('/lighthouse/dashboard/recommendation/undo', async (c) => {
  try {
    const moderator = await requireCurrentModerator();
    const subredditName = requireSubredditName();
    const stored = await getStoredRecommendation(redis, subredditName);
    const applied = stored?.autoApplied ?? stored?.manuallyApplied;
    if (!stored || !applied) {
      return c.json<DashboardActionResponse>(
        { status: 'error', message: 'No applied recommendation is available to undo.' },
        400,
      );
    }

    const now = Date.now();
    await undoRecommendationApplication(
      redis,
      subredditName,
      applied,
      `u/${moderator.username}`,
      now,
    );
    await saveStoredRecommendation(redis, subredditName, {
      ...stored,
      autoApplied: undefined,
      manuallyApplied: undefined,
    });
    await dismissRecommendation(redis, subredditName, stored.recommendation, now);

    return c.json<DashboardActionResponse>({
      status: 'ok',
      message: `Flag threshold restored to ${applied.from.toFixed(2)}.`,
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<DashboardActionResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<DashboardActionResponse>(
      { status: 'error', message: safeMessage(error, 'Could not undo threshold change.') },
      400,
    );
  }
});

api.get('/lighthouse/verdict/:contentId', async (c) => {
  const contentId = c.req.param('contentId');

  try {
    const moderator = await getCurrentModerator();
    if (!moderator) {
      return c.json<VerdictResponse>({
        status: 'ok',
        verdict: null,
      });
    }

    const existing = await getVerdict(redis, contentId);
    if (existing) {
      const metadata = await loadContentMetadata(contentId).catch(() => undefined);
      return c.json<VerdictResponse>({
        status: 'ok',
        verdict: toVerdictView(existing, 'cached', metadata),
      });
    }

    const scored = await scoreOnDemand(contentId);
    return c.json<VerdictResponse>({
      status: 'ok',
      verdict: toVerdictView(scored, 'scored'),
    });
  } catch (error) {
    return c.json<VerdictResponse>(
      {
        status: 'error',
        message: safeMessage(error, 'Could not score this item.'),
      },
      400,
    );
  }
});

api.post('/lighthouse/actions/feedback', async (c) => {
  try {
    const moderator = await requireCurrentModerator();

    const body = (await c.req.json().catch(() => null)) as {
      contentId?: unknown;
      feedback?: unknown;
    } | null;
    if (!isThingId(body?.contentId) || !isModeratorFeedback(body.feedback)) {
      return c.json<PanelActionResponse>(
        { status: 'error', message: 'Feedback request is missing a valid target.' },
        400,
      );
    }

    const verdict = await requireVerdict(body.contentId);
    const subredditName = requireSubredditName();
    const ts = Date.now();
    const seenField = feedbackSeenField({
      contentId: verdict.contentId,
      moderator: moderator.username,
      feedback: body.feedback,
    });
    const added = await redis.hSetNX(keys.feedbackSeen(subredditName), seenField, String(ts));
    if (added === 0) {
      return c.json<PanelActionResponse>({
        status: 'ok',
        message: 'Feedback already recorded.',
        duplicate: true,
      });
    }

    const entry = buildFeedbackEntry({
      verdict,
      moderator: moderator.username,
      feedback: body.feedback,
      ts,
    });
    await redis.zAdd(keys.feedback(subredditName), {
      member: JSON.stringify(entry),
      score: entry.ts,
    });
    await bumpPosteriorsForFeedback(redis, subredditName, verdict.pAi, body.feedback, ts);

    return c.json<PanelActionResponse>({
      status: 'ok',
      message: `Thanks - your feedback helps tune Lighthouse for r/${subredditName}.`,
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<PanelActionResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<PanelActionResponse>(
      { status: 'error', message: safeMessage(error, 'Could not record feedback.') },
      400,
    );
  }
});

api.get('/lighthouse/actions/removal-reasons', async (c) => {
  try {
    await requireCurrentModerator();

    const subredditName = requireSubredditName();
    const reasons = normalizeRemovalReasons(await reddit.getSubredditRemovalReasons(subredditName));

    return c.json<RemovalReasonsResponse>({
      status: 'ok',
      subredditName,
      reasons,
      defaultReasonId: defaultRemovalReasonId(reasons),
      manageUrl: `https://www.reddit.com/r/${subredditName}/about/removal`,
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<RemovalReasonsResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<RemovalReasonsResponse>(
      { status: 'error', message: safeMessage(error, 'Could not load removal reasons.') },
      400,
    );
  }
});

api.post('/lighthouse/actions/remove', async (c) => {
  try {
    await requireCurrentModerator();

    const body = (await c.req.json().catch(() => null)) as {
      contentId?: unknown;
      reasonId?: unknown;
    } | null;
    if (!isThingId(body?.contentId)) {
      return c.json<PanelActionResponse>(
        { status: 'error', message: 'Removal request is missing a valid target.' },
        400,
      );
    }

    const verdict = await requireVerdict(body.contentId);
    const reasonId = typeof body.reasonId === 'string' ? body.reasonId : '';
    await reddit.remove(body.contentId, false);
    await reddit.addRemovalNote({
      itemIds: [body.contentId],
      reasonId,
      modNote: buildRemovalModNote(verdict),
    });

    return c.json<PanelActionResponse>({
      status: 'ok',
      message: 'Removed and reason applied.',
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<PanelActionResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<PanelActionResponse>(
      { status: 'error', message: safeMessage(error, 'Could not remove this item.') },
      400,
    );
  }
});

api.post('/lighthouse/actions/approve', async (c) => {
  try {
    await requireCurrentModerator();

    const body = (await c.req.json().catch(() => null)) as { contentId?: unknown } | null;
    if (!isThingId(body?.contentId)) {
      return c.json<PanelActionResponse>(
        { status: 'error', message: 'Undo request is missing a valid target.' },
        400,
      );
    }

    await reddit.approve(body.contentId);
    return c.json<PanelActionResponse>({
      status: 'ok',
      message: 'Removal undone. The item is approved again.',
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<PanelActionResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<PanelActionResponse>(
      { status: 'error', message: safeMessage(error, 'Could not undo removal.') },
      400,
    );
  }
});

api.post('/lighthouse/actions/mod-note', async (c) => {
  try {
    await requireCurrentModerator();

    const body = (await c.req.json().catch(() => null)) as { contentId?: unknown } | null;
    if (!isThingId(body?.contentId)) {
      return c.json<PanelActionResponse>(
        { status: 'error', message: 'Mod-note request is missing a valid target.' },
        400,
      );
    }

    const verdict = await requireVerdict(body.contentId);
    const subredditName = requireSubredditName();
    const authorName = verdict.authorName ?? (await loadContentMetadata(body.contentId)).authorName;
    const note = buildUserModNote(verdict);

    try {
      await reddit.addModNote({
        subreddit: subredditName,
        user: authorName,
        label: 'BOT_BAN',
        note,
        redditId: body.contentId,
      });
    } catch {
      await reddit.addModNote({
        subreddit: subredditName,
        user: authorName,
        note,
        redditId: body.contentId,
      });
    }

    return c.json<PanelActionResponse>({
      status: 'ok',
      message: `Mod note added for u/${authorName}.`,
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<PanelActionResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<PanelActionResponse>(
      { status: 'error', message: safeMessage(error, 'Could not add a mod note.') },
      400,
    );
  }
});

async function scoreOnDemand(contentId: string): Promise<VerdictRecord> {
  const content = await loadContentForScoring(contentId);
  const verdict = await score(content.text, {
    redis,
    settings,
    subredditName: context.subredditName,
    kind: content.kind,
  });
  const record: VerdictRecord = {
    contentId,
    authorId: content.authorId,
    authorName: content.authorName,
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
    permalink: content.permalink,
    createdAt: content.createdAt,
    features: verdict.featureScores,
  };

  await putVerdict(redis, record);
  return record;
}

async function loadContentForScoring(contentId: string): Promise<{
  text: string;
  authorId: string;
  authorName: string;
  kind: 'post' | 'comment';
  permalink: string;
  createdAt: number;
}> {
  const kind = targetKindFromId(contentId);
  if (kind === 'comment') {
    const comment = await reddit.getCommentById(contentId as `t1_${string}`);
    return {
      text: comment.body,
      authorId: comment.authorId ?? comment.authorName ?? 'unknown',
      authorName: comment.authorName,
      kind,
      permalink: comment.permalink,
      createdAt: comment.createdAt.getTime(),
    };
  }

  if (!contentId.startsWith('t3_')) {
    throw new Error('Only Reddit post and comment IDs can be inspected.');
  }

  const post = await reddit.getPostById(contentId as `t3_${string}`);
  return {
    text: [post.title, post.body ?? ''].filter((part) => part.trim().length > 0).join('\n\n'),
    authorId: post.authorId ?? post.authorName ?? 'unknown',
    authorName: post.authorName,
    kind,
    permalink: post.permalink,
    createdAt: post.createdAt.getTime(),
  };
}

async function loadContentMetadata(contentId: string): Promise<{
  authorName: string;
  permalink: string;
  createdAt: number;
}> {
  const content = await loadContentForScoring(contentId);
  return {
    authorName: content.authorName,
    permalink: content.permalink,
    createdAt: content.createdAt,
  };
}

function toVerdictView(
  record: VerdictRecord,
  source: VerdictView['source'],
  metadata?: {
    authorName: string;
    permalink: string;
    createdAt: number;
  },
): VerdictView {
  return {
    contentId: record.contentId,
    authorId: record.authorId,
    authorName: record.authorName ?? metadata?.authorName,
    pAi: record.pAi,
    stage: record.stage,
    scoreStage1: record.scoreStage1,
    scoreStage2: record.scoreStage2,
    routingReason: record.routingReason,
    evidence: record.evidence,
    weightsVersion: record.weightsVersion,
    promptVersion: record.promptVersion,
    model: record.model,
    costUsd: record.costUsd,
    ts: record.ts,
    source,
    permalink: record.permalink ?? metadata?.permalink,
    createdAt: record.createdAt ?? metadata?.createdAt,
    features: record.features,
  };
}

async function toDashboardRecommendation(
  subredditName: string,
  stored: NonNullable<Awaited<ReturnType<typeof getStoredRecommendation>>>,
  activeThreshold: number,
): Promise<DashboardRecommendationView | null> {
  const recommendation = stored.recommendation;
  if (!recommendation.recommended || !shouldShowRecommendation(recommendation)) {
    return null;
  }

  const stat = recommendation.stats[thresholdKey(recommendation.recommended)];
  const posterior = recommendation.posteriors[thresholdKey(recommendation.recommended)];
  if (!stat || !posterior) {
    return null;
  }

  const dismissed = await isRecommendationDismissed(redis, subredditName, recommendation);

  return {
    recommended: recommendation.recommended,
    current:
      stored.autoApplied || stored.manuallyApplied ? activeThreshold : recommendation.current,
    reason: recommendation.reason === 'LOWER_THRESHOLD' ? 'LOWER_THRESHOLD' : 'RAISE_THRESHOLD',
    evidenceCount: recommendation.evidenceCount,
    precision: stat.mean,
    lowerBound95: stat.lowerBound95,
    upperBound95: betaUpperBound95(posterior),
    computedAt: stored.computedAt,
    dismissed,
    autoApplied: stored.autoApplied,
    manuallyApplied: stored.manuallyApplied,
  };
}

async function requireVerdict(contentId: `t1_${string}` | `t3_${string}`): Promise<VerdictRecord> {
  const verdict = await getVerdict(redis, contentId);
  if (!verdict) {
    throw new Error('Score this item before taking moderator action.');
  }

  return verdict;
}

function requireSubredditName(): string {
  const subredditName = context.subredditName;
  if (!subredditName) {
    throw new Error('Could not find subreddit context.');
  }

  return subredditName;
}

function safeMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message.slice(0, 180) : fallback;
}
