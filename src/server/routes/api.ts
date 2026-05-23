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
import { appendAudit, tailAudit } from '../storage/audit';
import {
  buildFeedbackEntry,
  buildRemovalModNote,
  buildUserModNote,
  classifyModeratorActionError,
  defaultRemovalReasonId,
  feedbackSeenField,
  isModeratorFeedback,
  isThingId,
  normalizeRemovalReasons,
} from '../actions/panelActions';
import {
  dismissRemovalReasonPrompt,
  getRemovalReasonPrompt,
  installSuggestedRemovalReasons,
} from '../actions/removalReasons';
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
import {
  EDITABLE_SETTING_NAMES,
  effectiveSettingsSource,
  getEffectiveSettings,
  saveSettingsOverrides,
} from '../settings/effective';
import { recordDashboardVerdict } from '../dashboard/metrics';
import { createPanelPost } from '../core/post';
import { redditPostUrl } from '../menu/actions';
import { getBreakerState } from '../detection/stage2/breaker';
import {
  LLM_PROVIDER_OPTIONS,
  apiKeyForSettings,
  providerForSetting,
  validateAllSettings,
} from '../settings';
import type {
  DashboardActionResponse,
  DashboardRangeDays,
  DashboardRecommendationView,
  DashboardResponse,
  DailyFlagCountView,
  DecrementResponse,
  HeadlineCardView,
  IncrementResponse,
  InitResponse,
  LighthouseInitResponse,
  LighthouseProviderOptionView,
  OffenderView,
  PanelActionResponse,
  RecentDetectionView,
  RemovalReasonsResponse,
  LighthouseSettingsEditableView,
  LighthouseSettingsResponse,
  LighthouseSettingsTestResponse,
  LighthouseSettingsUpdateResponse,
  SystemHealthView,
  VerdictResponse,
  VerdictView,
} from '../../shared/api';
import type { EditableSettingName, EditableSettingsOverrides } from '../settings/effective';
import type { LighthouseSettingsValues } from '../settings';
import type { VerdictRecord } from '../storage/verdicts';

type ErrorResponse = {
  status: 'error';
  message: string;
};

type SettingsUpdatePayload = {
  values?: Partial<LighthouseSettingsEditableView>;
};

export const api = new Hono();

const DAY_MS = 24 * 60 * 60 * 1000;
const APP_VERSION = 'v0.4.0';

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
    const rangeDays = dashboardRange(c.req.query('range'));
    const stored = await getStoredRecommendation(redis, subredditName);
    const recommendation = stored
      ? await toDashboardRecommendation(subredditName, stored, cfg.flagThreshold)
      : null;
    const moderator = await requireCurrentModerator();
    const now = Date.now();
    const [cards, chart, offenders, recent, health, removalReasonPrompt] = await Promise.all([
      loadHeadlineCards(subredditName, now, rangeDays),
      loadChart(subredditName, now, rangeDays),
      loadTopOffenders(subredditName, now, rangeDays),
      loadRecentDetections(subredditName, moderator.username, now),
      loadSystemHealth(subredditName, cfg, stored?.computedAt, recommendation),
      getRemovalReasonPrompt({ redis, reddit, subredditName }),
    ]);

    return c.json<DashboardResponse>({
      status: 'ok',
      subredditName,
      activeThreshold: cfg.flagThreshold,
      rangeDays,
      recommendation,
      removalReasonPrompt,
      removalReasonManageUrl: `https://www.reddit.com/r/${subredditName}/about/removal`,
      cards,
      chart,
      offenders,
      recent,
      health,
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

api.get('/lighthouse/settings', async (c) => {
  try {
    await requireCurrentModerator();

    const subredditName = requireSubredditName();
    const cfg = await getEffectiveSettings(redis, settings, subredditName);
    const hasLlmApiKey = Boolean(apiKeyForSettings(cfg));
    const errors = validateAllSettings(cfg);

    return c.json<LighthouseSettingsResponse>({
      status: 'ok',
      subredditName,
      values: toEditableSettingsView(cfg),
      providerOptions: providerOptionsView(),
      hasLlmApiKey,
      keySource: hasLlmApiKey ? 'devvit_secret' : 'missing',
      settingsUrl: appSettingsUrl(subredditName),
      errors,
      notices: settingsNotices(cfg, hasLlmApiKey),
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<LighthouseSettingsResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<LighthouseSettingsResponse>(
      { status: 'error', message: safeMessage(error, 'Could not load settings.') },
      400,
    );
  }
});

api.post('/lighthouse/settings', async (c) => {
  try {
    const moderator = await requireCurrentModerator();
    const subredditName = requireSubredditName();
    const body = (await c.req.json().catch(() => null)) as SettingsUpdatePayload | null;
    const updates = sanitizeSettingsUpdate(body?.values);
    const raw: LighthouseSettingsValues = await settings
      .getAll<LighthouseSettingsValues>()
      .catch(() => ({}));
    const candidate: LighthouseSettingsValues = {
      ...raw,
      ...(await getEffectiveSettings(redis, settings, subredditName)),
      ...updates,
    };
    const errors = validateAllSettings(candidate);
    if (errors.length > 0) {
      return c.json<LighthouseSettingsUpdateResponse>(
        {
          status: 'error',
          message: errors[0] ?? 'Settings need attention.',
          errors,
        },
        400,
      );
    }

    const now = Date.now();
    await saveSettingsOverrides(redis, subredditName, updates, now);
    const saved = await getEffectiveSettings(redis, settings, subredditName);
    await appendAudit(redis, subredditName, {
      type: 'SETTINGS_CHANGED',
      actor: `u/${moderator.username}`,
      ts: now,
      meta: { fields: Object.keys(updates).sort() },
    });

    return c.json<LighthouseSettingsUpdateResponse>({
      status: 'ok',
      message: 'Settings saved.',
      values: toEditableSettingsView(saved),
      errors: validateAllSettings(saved),
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<LighthouseSettingsUpdateResponse>(
        { status: 'error', message: error.message },
        403,
      );
    }

    return c.json<LighthouseSettingsUpdateResponse>(
      { status: 'error', message: safeMessage(error, 'Could not save settings.') },
      400,
    );
  }
});

api.post('/lighthouse/settings/test-connection', async (c) => {
  try {
    const moderator = await requireCurrentModerator();
    const subredditName = requireSubredditName();
    const cfg = await getEffectiveSettings(redis, settings, subredditName);
    const apiKey = apiKeyForSettings(cfg);
    if (!apiKey) {
      return c.json<LighthouseSettingsTestResponse>(
        {
          status: 'error',
          message: 'No LLM API key is configured in secure app settings.',
        },
        400,
      );
    }

    const provider = providerForSetting(cfg.llmProvider);
    const response = await provider.call(
      {
        prompt: 'Reply with JSON only: {"status":"ok"}',
        maxTokens: 24,
        temperature: 0,
        timeoutMs: 5_000,
        thinkingBudget: 0,
      },
      apiKey,
    );
    const ts = Date.now();
    await appendAudit(redis, subredditName, {
      type: 'LLM_CONNECTION_TESTED',
      actor: `u/${moderator.username}`,
      ts,
      meta: {
        provider: provider.id,
        model: response.model,
        latencyMs: response.latencyMs,
      },
    });

    return c.json<LighthouseSettingsTestResponse>({
      status: 'ok',
      message: 'Connection passed.',
      provider: provider.id,
      model: response.model,
      latencyMs: response.latencyMs,
      costUsd: response.costUsd,
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<LighthouseSettingsTestResponse>(
        { status: 'error', message: error.message },
        403,
      );
    }

    return c.json<LighthouseSettingsTestResponse>(
      { status: 'error', message: safeMessage(error, 'Connection test failed.') },
      400,
    );
  }
});

api.post('/lighthouse/dashboard/removal-reasons/install', async (c) => {
  try {
    const moderator = await requireCurrentModerator();
    const subredditName = requireSubredditName();
    const result = await installSuggestedRemovalReasons({
      redis,
      reddit,
      subredditName,
      actor: `u/${moderator.username}`,
    });

    const message =
      result.installed.length > 0
        ? `Installed ${result.installed.length} removal reason${result.installed.length === 1 ? '' : 's'}.`
        : 'Lighthouse removal reasons are already installed.';

    return c.json<DashboardActionResponse>({ status: 'ok', message });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<DashboardActionResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<DashboardActionResponse>(
      { status: 'error', message: safeMessage(error, 'Could not install removal reasons.') },
      400,
    );
  }
});

api.post('/lighthouse/dashboard/removal-reasons/dismiss', async (c) => {
  try {
    const moderator = await requireCurrentModerator();
    const subredditName = requireSubredditName();
    const ts = Date.now();
    await dismissRemovalReasonPrompt(redis, subredditName, ts);
    await appendAudit(redis, subredditName, {
      type: 'RECOMMENDATION_DISMISSED',
      actor: `u/${moderator.username}`,
      ts,
      meta: { prompt: 'removal_reasons' },
    });

    return c.json<DashboardActionResponse>({
      status: 'ok',
      message: 'Lighthouse will ask again later.',
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<DashboardActionResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<DashboardActionResponse>(
      { status: 'error', message: safeMessage(error, 'Could not dismiss this prompt.') },
      400,
    );
  }
});

api.post('/lighthouse/dashboard/open-panel', async (c) => {
  try {
    await requireCurrentModerator();

    const body = (await c.req.json().catch(() => null)) as { contentId?: unknown } | null;
    if (!isThingId(body?.contentId)) {
      return c.json<DashboardActionResponse>(
        { status: 'error', message: 'Panel request is missing a valid target.' },
        400,
      );
    }

    const panel = await createPanelPost(body.contentId, targetKindFromId(body.contentId));
    return c.json<DashboardActionResponse & { navigateTo: string }>({
      status: 'ok',
      message: 'Opening evidence panel.',
      navigateTo: redditPostUrl(requireSubredditName(), panel.id),
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<DashboardActionResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<DashboardActionResponse>(
      { status: 'error', message: safeMessage(error, 'Could not open evidence panel.') },
      400,
    );
  }
});

api.post('/lighthouse/dashboard/offenders/mod-note', async (c) => {
  try {
    const moderator = await requireCurrentModerator();

    const body = (await c.req.json().catch(() => null)) as {
      authorName?: unknown;
      contentId?: unknown;
    } | null;
    if (typeof body?.authorName !== 'string' || !isThingId(body.contentId)) {
      return c.json<DashboardActionResponse>(
        { status: 'error', message: 'Mod-note request is missing an offender.' },
        400,
      );
    }

    const subredditName = requireSubredditName();
    const ts = Date.now();
    await reddit.addModNote({
      subreddit: subredditName,
      user: body.authorName,
      note: `Lighthouse: repeated high-confidence flags; latest item ${body.contentId}.`,
      redditId: body.contentId,
    });
    await appendAudit(redis, subredditName, {
      type: 'MOD_NOTE_CREATED',
      actor: `u/${moderator.username}`,
      contentId: body.contentId,
      ts,
      meta: { targetUser: body.authorName, source: 'dashboard_offender' },
    });

    return c.json<DashboardActionResponse>({
      status: 'ok',
      message: `Mod note added for u/${body.authorName}.`,
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<DashboardActionResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<DashboardActionResponse>(
      { status: 'error', message: safeMessage(error, 'Could not add offender mod note.') },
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
    const moderator = await requireCurrentModerator();

    const subredditName = requireSubredditName();
    const stored = await getStoredRecommendation(redis, subredditName);
    if (stored) {
      const ts = Date.now();
      await dismissRecommendation(redis, subredditName, stored.recommendation, ts);
      await appendAudit(redis, subredditName, {
        type: 'RECOMMENDATION_DISMISSED',
        actor: `u/${moderator.username}`,
        ts,
        meta: {
          prompt: 'threshold_recommendation',
          recommended: stored.recommendation.recommended,
          reason: stored.recommendation.reason,
        },
      });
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
    const metadata = await loadContentMetadata(contentId).catch(() => undefined);
    return c.json<VerdictResponse>({
      status: 'ok',
      verdict: toVerdictView(scored, 'scored', metadata),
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
    await bumpPosteriorsForFeedback(
      redis,
      subredditName,
      verdict.pAi,
      body.feedback,
      ts,
      seenField,
    );
    await appendAudit(redis, subredditName, {
      type: 'FEEDBACK',
      actor: `u/${moderator.username}`,
      contentId: verdict.contentId,
      ts,
      meta: {
        feedback: body.feedback,
        pAi: verdict.pAi,
        stage: verdict.stage,
      },
    });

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
    const moderator = await requireCurrentModerator();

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
    const subredditName = requireSubredditName();
    const ts = Date.now();
    const reasonId = typeof body.reasonId === 'string' ? body.reasonId : '';
    await reddit.remove(body.contentId, false);
    await reddit.addRemovalNote({
      itemIds: [body.contentId],
      reasonId,
      modNote: buildRemovalModNote(verdict),
    });
    await appendAudit(redis, subredditName, {
      type: 'REMOVAL_APPLIED',
      actor: `u/${moderator.username}`,
      contentId: body.contentId,
      ts,
      meta: {
        reasonId,
        pAi: verdict.pAi,
        stage: verdict.stage,
      },
    });

    return c.json<PanelActionResponse>({
      status: 'ok',
      message: 'Removed and reason applied.',
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<PanelActionResponse>({ status: 'error', message: error.message }, 403);
    }

    const friendly = classifyModeratorActionError(error, 'remove');
    if (friendly.status === 'ok') {
      return c.json<PanelActionResponse>(friendly);
    }

    return c.json<PanelActionResponse>(friendly, 400);
  }
});

api.post('/lighthouse/actions/approve', async (c) => {
  try {
    const moderator = await requireCurrentModerator();

    const body = (await c.req.json().catch(() => null)) as { contentId?: unknown } | null;
    if (!isThingId(body?.contentId)) {
      return c.json<PanelActionResponse>(
        { status: 'error', message: 'Undo request is missing a valid target.' },
        400,
      );
    }

    await reddit.approve(body.contentId);
    await appendAudit(redis, requireSubredditName(), {
      type: 'REMOVAL_UNDONE',
      actor: `u/${moderator.username}`,
      contentId: body.contentId,
      ts: Date.now(),
    });
    return c.json<PanelActionResponse>({
      status: 'ok',
      message: 'Removal undone. The item is approved again.',
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<PanelActionResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<PanelActionResponse>(classifyModeratorActionError(error, 'approve'), 400);
  }
});

api.post('/lighthouse/actions/mod-note', async (c) => {
  try {
    const moderator = await requireCurrentModerator();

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
    const ts = Date.now();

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
    await appendAudit(redis, subredditName, {
      type: 'MOD_NOTE_CREATED',
      actor: `u/${moderator.username}`,
      contentId: body.contentId,
      ts,
      meta: { targetUser: authorName, source: 'evidence_panel' },
    });

    return c.json<PanelActionResponse>({
      status: 'ok',
      message: `Mod note added for u/${authorName}.`,
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json<PanelActionResponse>({ status: 'error', message: error.message }, 403);
    }

    return c.json<PanelActionResponse>(classifyModeratorActionError(error, 'mod-note'), 400);
  }
});

function dashboardRange(value: string | undefined): DashboardRangeDays {
  if (value === '7') {
    return 7;
  }
  if (value === '90') {
    return 90;
  }

  return 30;
}

function daysToMs(days: DashboardRangeDays): number {
  return days * DAY_MS;
}

function toEditableSettingsView(
  cfg: Awaited<ReturnType<typeof getEffectiveSettings>>,
): LighthouseSettingsEditableView {
  return {
    llmProvider: cfg.llmProvider,
    enableStage2: cfg.enableStage2,
    thresholdLow: cfg.thresholdLow,
    thresholdHigh: cfg.thresholdHigh,
    flagThreshold: cfg.flagThreshold,
    autoModNoteAt: cfg.autoModNoteAt,
    minBodyLength: cfg.minBodyLength,
    dailyBudgetUSD: cfg.dailyBudgetUSD,
    scopePosts: cfg.scopePosts,
    scopeComments: cfg.scopeComments,
    ignoreModerators: cfg.ignoreModerators,
    ignoreContributors: cfg.ignoreContributors,
    calibrationAuto: cfg.calibrationAuto,
    weeklyDigestEnabled: cfg.weeklyDigestEnabled,
  };
}

function providerOptionsView(): LighthouseProviderOptionView[] {
  return LLM_PROVIDER_OPTIONS.map((option) => {
    const provider = providerForSetting(option.value);
    return {
      label: option.label,
      value: option.value,
      model: provider.model ?? provider.id,
    };
  });
}

function settingsNotices(
  cfg: Awaited<ReturnType<typeof getEffectiveSettings>>,
  hasLlmApiKey: boolean,
): string[] {
  const notices = ['API keys stay in Devvit app settings and are not stored in this custom post.'];
  if (!cfg.enableStage2) {
    notices.push('LLM review is off. Borderline items will use the local detector only.');
  } else if (!hasLlmApiKey) {
    notices.push('Add an API key in secure app settings before LLM review can run.');
  } else {
    notices.push('Borderline items can use the configured LLM provider.');
  }

  return notices;
}

function appSettingsUrl(subredditName: string): string {
  return `https://www.reddit.com/r/${encodeURIComponent(subredditName)}/about/edit?page=apps`;
}

function sanitizeSettingsUpdate(
  input: Partial<LighthouseSettingsEditableView> | undefined,
): EditableSettingsOverrides {
  const updates: EditableSettingsOverrides = {};
  if (!input) {
    return updates;
  }

  for (const name of EDITABLE_SETTING_NAMES) {
    const value = input[name];
    if (value === undefined) {
      continue;
    }
    if (name === 'llmProvider') {
      Object.assign(updates, { [name]: String(value) });
      continue;
    }
    if (isBooleanSettingName(name)) {
      Object.assign(updates, { [name]: value === true || value === 'true' });
      continue;
    }

    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      Object.assign(updates, { [name]: parsed });
    }
  }

  return updates;
}

function isBooleanSettingName(name: EditableSettingName): boolean {
  return (
    name === 'enableStage2' ||
    name === 'scopePosts' ||
    name === 'scopeComments' ||
    name === 'ignoreModerators' ||
    name === 'ignoreContributors' ||
    name === 'calibrationAuto' ||
    name === 'weeklyDigestEnabled'
  );
}

async function loadHeadlineCards(
  subredditName: string,
  now: number,
  rangeDays: DashboardRangeDays,
): Promise<HeadlineCardView[]> {
  const rangeMs = daysToMs(rangeDays);
  const currentStart = now - rangeMs;
  const previousStart = currentStart - rangeMs;
  const comparisonLabel = `previous ${rangeDays}d`;
  const scored = await countZsetWindow(keys.scored(subredditName), currentStart, now);
  const scoredPrev = await countZsetWindow(
    keys.scored(subredditName),
    previousStart,
    currentStart,
  );
  const flagged = await countZsetWindow(keys.flagged(subredditName), currentStart, now);
  const flaggedPrev = await countZsetWindow(
    keys.flagged(subredditName),
    previousStart,
    currentStart,
  );
  const [confirmed, confirmedPrev] = await Promise.all([
    countFeedback(subredditName, 'YES', currentStart, now),
    countFeedback(subredditName, 'YES', previousStart, currentStart),
  ]);
  const spendToday =
    Number((await redis.get(keys.budget(subredditName, todayUtc()))) ?? '0') / 1_000_000;

  return [
    {
      id: 'scored30d',
      label: `Items scored ${rangeDays}d`,
      value: scored,
      prevValue: scoredPrev,
      format: 'count',
      windowDays: rangeDays,
      comparisonLabel,
    },
    {
      id: 'flagged30d',
      label: `Items flagged ${rangeDays}d`,
      value: flagged,
      prevValue: flaggedPrev,
      format: 'count',
      windowDays: rangeDays,
      comparisonLabel,
    },
    {
      id: 'confirmedAi',
      label: 'Mods confirmed AI',
      value: confirmed,
      prevValue: confirmedPrev,
      format: 'count',
      windowDays: rangeDays,
      comparisonLabel,
    },
    {
      id: 'budgetToday',
      label: 'Budget spent today',
      value: spendToday,
      prevValue: 0,
      format: 'currency',
    },
  ];
}

async function loadChart(
  subredditName: string,
  now: number,
  rangeDays: DashboardRangeDays,
): Promise<DailyFlagCountView[]> {
  const start = startOfUtcDay(now - (rangeDays - 1) * DAY_MS);
  const flaggedRows = await redis.zRange(keys.flagged(subredditName), start, now, {
    by: 'score',
  });
  const feedbackRows = await redis.zRange(keys.feedback(subredditName), start, now, {
    by: 'score',
  });
  const yesByContent = new Set<string>();
  for (const row of feedbackRows) {
    const entry = parseFeedbackEntry(row.member);
    if (entry?.feedback === 'YES') {
      yesByContent.add(entry.contentId);
    }
  }

  const buckets = new Map<string, DailyFlagCountView>();
  for (let i = 0; i < rangeDays; i += 1) {
    const day = start + i * 24 * 60 * 60 * 1000;
    buckets.set(dayKey(day), { date: dayKey(day), confirmedAi: 0, awaitingFeedback: 0 });
  }

  for (const row of flaggedRows) {
    const bucket = buckets.get(dayKey(row.score));
    if (!bucket) {
      continue;
    }
    if (yesByContent.has(row.member)) {
      bucket.confirmedAi += 1;
    } else {
      bucket.awaitingFeedback += 1;
    }
  }

  return [...buckets.values()];
}

async function loadTopOffenders(
  subredditName: string,
  now: number,
  rangeDays: DashboardRangeDays,
): Promise<OffenderView[]> {
  const rows = await redis.zRange(keys.flagged(subredditName), now - daysToMs(rangeDays), now, {
    by: 'score',
  });
  const grouped = new Map<
    string,
    {
      authorId: string;
      username: string;
      count: number;
      lastFlagAt: number;
      lastContentId: `t1_${string}` | `t3_${string}`;
    }
  >();

  for (const row of rows) {
    const verdict = await getVerdict(redis, row.member);
    if (!verdict) {
      continue;
    }

    const authorId = verdict.authorId || verdict.authorName || 'unknown';
    const current = grouped.get(authorId);
    const lastFlagAt = Math.max(current?.lastFlagAt ?? 0, row.score);
    grouped.set(authorId, {
      authorId,
      username: verdict.authorName ?? current?.username ?? authorId,
      count: (current?.count ?? 0) + 1,
      lastFlagAt,
      lastContentId:
        row.score >= (current?.lastFlagAt ?? 0) && isThingId(row.member)
          ? row.member
          : (current?.lastContentId ?? 't3_unknown'),
    });
  }

  return [...grouped.values()]
    .sort((a, b) => b.count - a.count || b.lastFlagAt - a.lastFlagAt)
    .slice(0, 10)
    .map((offender) => ({
      ...offender,
      windowDays: rangeDays,
      profileUrl: `https://www.reddit.com/user/${encodeURIComponent(offender.username)}/`,
    }));
}

async function loadRecentDetections(
  subredditName: string,
  moderator: string,
  now: number,
): Promise<RecentDetectionView[]> {
  const [rows, seen] = await Promise.all([
    redis.zRange(keys.flagged(subredditName), 0, 19, {
      by: 'rank',
      reverse: true,
    }),
    redis.hGetAll(keys.feedbackSeen(subredditName)),
  ]);

  const recent: RecentDetectionView[] = [];
  for (const row of rows) {
    const verdict = await getVerdict(redis, row.member);
    if (!verdict) {
      continue;
    }

    const metadata = await loadContentMetadata(row.member).catch(() => undefined);
    recent.push({
      contentId: row.member,
      kind: targetKindFromId(row.member),
      excerpt: excerptFromVerdict(verdict, metadata),
      pAi: verdict.pAi,
      ageMs: Math.max(0, now - (metadata?.createdAt ?? verdict.ts)),
      permalink: verdict.permalink ?? metadata?.permalink,
      authorName: verdict.authorName ?? metadata?.authorName,
      voted:
        seen[feedbackSeenField({ contentId: row.member, moderator, feedback: 'YES' })] !==
          undefined ||
        seen[feedbackSeenField({ contentId: row.member, moderator, feedback: 'NO' })] !==
          undefined ||
        seen[feedbackSeenField({ contentId: row.member, moderator, feedback: 'UNSURE' })] !==
          undefined,
    });
  }

  return recent;
}

async function loadSystemHealth(
  subredditName: string,
  cfg: Awaited<ReturnType<typeof getEffectiveSettings>>,
  lastNightlyAt: number | undefined,
  recommendation: DashboardRecommendationView | null,
): Promise<SystemHealthView> {
  const provider = providerForSetting(cfg.llmProvider);
  const breaker = await getBreakerState(redis, provider.id);
  const calibrationEvents = await totalCalibrationEvents(subredditName);
  const auditTail = await tailAudit(redis, subredditName, 50);

  return {
    provider: provider.model ?? provider.id,
    providerStatus:
      breaker.state === 'OPEN'
        ? 'Breaker open'
        : breaker.state === 'HALF_OPEN'
          ? 'Half-open'
          : 'Healthy',
    breakerState: `${breaker.state}/${breaker.failures}`,
    lastCallAgeMs: Math.max(0, Date.now() - breaker.updatedAt),
    calibrationVersion: `v${Math.max(1, Math.floor(calibrationEvents / 10))}`,
    calibrationEvents,
    recommendedThreshold: recommendation?.recommended,
    lastNightlyAt,
    nextNightlyAt: nextNightlyUtc(Date.now()),
    appVersion: APP_VERSION,
    auditTail: auditTail.map((entry) => ({
      type: entry.type,
      ts: entry.ts,
      actor: entry.actor,
      contentId: entry.contentId,
    })),
  };
}

async function scoreOnDemand(contentId: string): Promise<VerdictRecord> {
  const content = await loadContentForScoring(contentId);
  const verdict = await score(content.text, {
    redis,
    settings: context.subredditName
      ? effectiveSettingsSource(redis, settings, context.subredditName)
      : settings,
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
  if (context.subredditName) {
    const cfg = await getEffectiveSettings(redis, settings, context.subredditName);
    await recordDashboardVerdict(redis, context.subredditName, record, cfg.flagThreshold);
  }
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
  kind: 'post' | 'comment';
  text: string;
}> {
  const content = await loadContentForScoring(contentId);
  return {
    authorName: content.authorName,
    permalink: content.permalink,
    createdAt: content.createdAt,
    kind: content.kind,
    text: content.text,
  };
}

function toVerdictView(
  record: VerdictRecord,
  source: VerdictView['source'],
  metadata?: {
    authorName: string;
    permalink: string;
    createdAt: number;
    kind?: 'post' | 'comment';
    text?: string;
  },
): VerdictView {
  return {
    contentId: record.contentId,
    authorId: record.authorId,
    authorName: record.authorName ?? metadata?.authorName,
    kind: metadata?.kind ?? targetKindFromId(record.contentId),
    excerpt: excerptFromVerdict(record, metadata),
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

async function countZsetWindow(key: string, start: number, end: number): Promise<number> {
  return (await redis.zRange(key, start, end, { by: 'score' })).length;
}

async function countFeedback(
  subredditName: string,
  feedback: 'YES' | 'NO' | 'UNSURE',
  start: number,
  end: number,
): Promise<number> {
  const rows = await redis.zRange(keys.feedback(subredditName), start, end, { by: 'score' });
  return rows.filter((row) => parseFeedbackEntry(row.member)?.feedback === feedback).length;
}

async function totalCalibrationEvents(subredditName: string): Promise<number> {
  const posteriors = await Promise.all(
    ['0.65', '0.75', '0.85', '0.95'].map((threshold) =>
      redis.hGetAll(keys.calibration(subredditName, threshold)),
    ),
  );

  return posteriors.reduce((sum, posterior) => {
    const alpha = Number(posterior.alpha ?? '1');
    const beta = Number(posterior.beta ?? '1');
    return sum + Math.max(0, alpha + beta - 2);
  }, 0);
}

function parseFeedbackEntry(input: string): { contentId: string; feedback: string } | null {
  try {
    const parsed = JSON.parse(input) as { contentId?: unknown; feedback?: unknown };
    if (typeof parsed.contentId === 'string' && typeof parsed.feedback === 'string') {
      return { contentId: parsed.contentId, feedback: parsed.feedback };
    }
  } catch {
    return null;
  }

  return null;
}

function excerptFromVerdict(
  verdict: VerdictRecord,
  metadata:
    | {
        authorName: string;
        permalink: string;
        createdAt: number;
        text?: string;
      }
    | undefined,
): string {
  const fromEvidence = verdict.evidence.find((item) => item.trim().length > 0);
  const text = metadata?.text ?? fromEvidence ?? verdict.contentId;
  return text.replace(/\s+/g, ' ').trim().slice(0, 120);
}

function startOfUtcDay(ts: number): number {
  const date = new Date(ts);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function dayKey(ts: number): string {
  return new Date(startOfUtcDay(ts)).toISOString().slice(0, 10);
}

function todayUtc(): string {
  return dayKey(Date.now()).replace(/-/g, '');
}

function nextNightlyUtc(now: number): number {
  const date = new Date(now);
  const candidate = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 2, 30);

  return candidate > now ? candidate : candidate + 24 * 60 * 60 * 1000;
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
  return error instanceof Error
    ? error.message.replace(/[A-Za-z0-9_-]{24,}/g, '[redacted]').slice(0, 180)
    : fallback;
}
