import { Hono } from 'hono';
import type { TaskRequest } from '@devvit/scheduler';
import { context, redis, scheduler as devvitScheduler, settings } from '@devvit/web/server';
import { recommendThreshold } from '../calibration/recommend';
import {
  applyRecommendation,
  saveStoredRecommendation,
  type StoredRecommendation,
} from '../calibration/storedRecommendation';
import { getEffectiveSettings } from '../settings/effective';
import { keys } from '../storage/keys';

type SchedulerResponse = {
  status: 'success';
  message: string;
  recommendation?: StoredRecommendation;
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

function stringData(data: TaskRequest['data'], name: string): string | undefined {
  const value = data?.[name];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}
