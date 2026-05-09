import { Hono } from 'hono';
import type { TaskRequest } from '@devvit/scheduler';
import { context, redis, reddit, scheduler as devvitScheduler, settings } from '@devvit/web/server';
import { recommendThreshold } from '../calibration/recommend';
import {
  applyRecommendation,
  saveStoredRecommendation,
  type StoredRecommendation,
} from '../calibration/storedRecommendation';
import { runWeeklyDigest, type WeeklyDigestResult } from '../scheduler/weeklyDigest';
import { getEffectiveSettings } from '../settings/effective';
import { keys } from '../storage/keys';

type SchedulerResponse = {
  status: 'success';
  message: string;
  recommendation?: StoredRecommendation;
  digest?: WeeklyDigestResult;
};

export const scheduler = new Hono();

scheduler.post('/nightly-calibration', async (c) => {
  const input = await c.req.json<TaskRequest | undefined>().catch(() => undefined);
  const subredditName = context.subredditName ?? stringData(input?.data, 'subredditName');
  if (!subredditName) {
    throw new Error('Nightly calibration requires subreddit context.');
  }

  const stored = await runNightlyCalibration(subredditName);

  return c.json<SchedulerResponse>(
    {
      status: 'success',
      message: 'Lighthouse nightly calibration completed.',
      recommendation: stored,
    },
    200,
  );
});

scheduler.post('/weekly-digest', async (c) => {
  const input = await c.req.json<TaskRequest | undefined>().catch(() => undefined);
  const subredditName = context.subredditName ?? stringData(input?.data, 'subredditName');
  const subredditId = context.subredditId ?? stringData(input?.data, 'subredditId');
  if (!subredditName || !subredditId) {
    throw new Error('Weekly digest requires subreddit context.');
  }

  const digest = await runWeeklyDigest({
    redis,
    reddit,
    settings,
    subredditName,
    subredditId,
  });

  return c.json<SchedulerResponse>(
    {
      status: 'success',
      message:
        digest.status === 'sent'
          ? 'Lighthouse weekly digest sent.'
          : `Lighthouse weekly digest skipped: ${digest.reason}.`,
      digest,
    },
    200,
  );
});

export async function runNightlyCalibration(subredditName: string): Promise<StoredRecommendation> {
  const cfg = await getEffectiveSettings(redis, settings, subredditName);
  const recommendation = await recommendThreshold(redis, subredditName, {
    currentThreshold: cfg.flagThreshold,
  });
  const computedAt = Date.now();
  const stored: StoredRecommendation = { recommendation, computedAt };

  if (
    cfg.calibrationAuto &&
    recommendation.recommended !== null &&
    recommendation.reason !== 'CONFIRMS_CURRENT'
  ) {
    const applied = await applyRecommendation(
      redis,
      subredditName,
      recommendation,
      'auto',
      computedAt,
    );
    stored.autoApplied = {
      from: applied.from,
      to: applied.to,
      appliedAt: computedAt,
    };
  }

  await saveStoredRecommendation(redis, subredditName, stored);
  console.log(
    '[Lighthouse] nightly calibration completed',
    JSON.stringify({
      subredditName,
      recommended: recommendation.recommended,
      reason: recommendation.reason,
      evidenceCount: recommendation.evidenceCount,
      autoApplied: Boolean(stored.autoApplied),
    }),
  );

  return stored;
}

export async function ensureNightlyCalibrationSchedule(): Promise<string | undefined> {
  const subredditName = context.subredditName;
  if (!subredditName) {
    console.warn('[Lighthouse] nightly schedule skipped: subreddit missing');
    return undefined;
  }

  const existing = await devvitScheduler
    .listJobs()
    .then((jobs) =>
      jobs.find(
        (job) => job.name === 'nightlyCalibration' && 'cron' in job && job.cron === '30 2 * * *',
      ),
    )
    .catch(() => undefined);
  if (existing) {
    await redis.set(keys.nightlySchedule(subredditName), existing.id);
    return existing.id;
  }

  const previousJobId = await redis.get(keys.nightlySchedule(subredditName));
  if (previousJobId) {
    await devvitScheduler.cancelJob(previousJobId).catch(() => undefined);
  }

  const jobId = await devvitScheduler.runJob({
    name: 'nightlyCalibration',
    cron: '30 2 * * *',
    data: { subredditName },
  });
  await redis.set(keys.nightlySchedule(subredditName), jobId);

  return jobId;
}

export async function ensureWeeklyDigestSchedule(): Promise<string | undefined> {
  const subredditName = context.subredditName;
  const subredditId = context.subredditId;
  if (!subredditName || !subredditId) {
    console.warn('[Lighthouse] weekly digest schedule skipped: subreddit missing');
    return undefined;
  }

  const existing = await devvitScheduler
    .listJobs()
    .then((jobs) =>
      jobs.find((job) => job.name === 'weeklyDigest' && 'cron' in job && job.cron === '0 14 * * 1'),
    )
    .catch(() => undefined);
  if (existing) {
    await redis.set(keys.weeklyDigestSchedule(subredditName), existing.id);
    return existing.id;
  }

  const previousJobId = await redis.get(keys.weeklyDigestSchedule(subredditName));
  if (previousJobId) {
    await devvitScheduler.cancelJob(previousJobId).catch(() => undefined);
  }

  const jobId = await devvitScheduler.runJob({
    name: 'weeklyDigest',
    cron: '0 14 * * 1',
    data: { subredditName, subredditId },
  });
  await redis.set(keys.weeklyDigestSchedule(subredditName), jobId);

  return jobId;
}

function stringData(data: TaskRequest['data'], name: string): string | undefined {
  const value = data?.[name];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}
