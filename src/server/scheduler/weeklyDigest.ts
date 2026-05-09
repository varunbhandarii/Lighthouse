import { getStoredRecommendation } from '../calibration/storedRecommendation';
import { MICROCENTS_PER_USD, todayUtc } from '../detection/stage2/budget';
import { redditPostUrl } from '../menu/actions';
import { getEffectiveSettings } from '../settings/effective';
import { appendAudit } from '../storage/audit';
import { keys } from '../storage/keys';
import { getVerdict } from '../storage/verdicts';

import type { EffectiveLighthouseSettings } from '../settings/effective';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const DIGEST_DEDUPE_MS = 6 * 24 * 60 * 60 * 1000;

interface ZRow {
  member: string;
  score: number;
}

interface WeeklyDigestRedis {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string): Promise<unknown>;
  hGetAll(key: string): Promise<Record<string, string> | undefined>;
  zAdd(key: string, member: { member: string; score: number }): Promise<unknown>;
  zCard(key: string): Promise<number>;
  zRemRangeByRank(key: string, start: number, stop: number): Promise<unknown>;
  zRange(
    key: string,
    start: number,
    stop: number,
    options?: { by: 'rank' | 'score'; reverse?: boolean },
  ): Promise<ZRow[]>;
}

interface WeeklyDigestSettings {
  getAll<T extends object>(): Promise<T>;
}

interface WeeklyDigestReddit {
  modMail: {
    createModInboxConversation(input: {
      subredditId: string;
      subject: string;
      bodyMarkdown: string;
    }): Promise<unknown>;
  };
}

export interface WeeklyDigestTopOffender {
  authorId: string;
  authorName: string;
  count: number;
}

export interface WeeklyDigestStats {
  subredditName: string;
  dashboardUrl: string;
  currentThreshold: number;
  scoredCount: number;
  flaggedCount: number;
  flagRate: number;
  confirmedAiCount: number;
  rejectedAiCount: number;
  precision: number | null;
  llmSpendUsd: number;
  llmBudgetUsd: number;
  recommendation: {
    current: number;
    recommended: number | null;
    reason: string;
    evidenceCount: number;
  } | null;
  topOffenders: WeeklyDigestTopOffender[];
}

export type WeeklyDigestResult =
  | {
      status: 'sent';
      subject: string;
      bodyMarkdown: string;
      stats: WeeklyDigestStats;
    }
  | {
      status: 'skipped';
      reason: 'disabled' | 'recently_sent';
      lastSentAt?: number;
    };

export async function runWeeklyDigest(input: {
  redis: WeeklyDigestRedis;
  reddit: WeeklyDigestReddit;
  settings: WeeklyDigestSettings;
  subredditName: string;
  subredditId: string;
  actor?: string;
  now?: number;
}): Promise<WeeklyDigestResult> {
  const now = input.now ?? Date.now();
  const cfg = await getEffectiveSettings(input.redis, input.settings, input.subredditName);

  if (!cfg.weeklyDigestEnabled) {
    await recordDigestSkip(input.redis, input.subredditName, 'disabled', input.actor, now);
    return { status: 'skipped', reason: 'disabled' };
  }

  const lastSentAt = numberOrUndefined(await input.redis.get(keys.digestLast(input.subredditName)));
  if (lastSentAt !== undefined && now - lastSentAt < DIGEST_DEDUPE_MS) {
    await recordDigestSkip(input.redis, input.subredditName, 'recently_sent', input.actor, now, {
      lastSentAt,
    });
    return { status: 'skipped', reason: 'recently_sent', lastSentAt };
  }

  const stats = await collectWeeklyDigestStats(input.redis, input.subredditName, cfg, now);
  const subject = `Lighthouse weekly digest for r/${input.subredditName}`;
  const bodyMarkdown = buildWeeklyDigestBody(stats);

  await input.reddit.modMail.createModInboxConversation({
    subredditId: input.subredditId,
    subject,
    bodyMarkdown,
  });
  await input.redis.set(keys.digestLast(input.subredditName), String(now));
  await appendAudit(input.redis, input.subredditName, {
    type: 'WEEKLY_DIGEST_SENT',
    ts: now,
    actor: input.actor ?? 'system',
    meta: {
      scoredCount: stats.scoredCount,
      flaggedCount: stats.flaggedCount,
      confirmedAiCount: stats.confirmedAiCount,
      llmSpendUsd: roundCurrency(stats.llmSpendUsd),
    },
  });

  return { status: 'sent', subject, bodyMarkdown, stats };
}

export async function collectWeeklyDigestStats(
  redis: WeeklyDigestRedis,
  subredditName: string,
  cfg: Pick<EffectiveLighthouseSettings, 'flagThreshold' | 'dailyBudgetUSD'>,
  now = Date.now(),
): Promise<WeeklyDigestStats> {
  const start = now - WEEK_MS;
  const [scoredRows, flaggedRows, feedbackRows, storedRecommendation, dashboardPostId, spendUsd] =
    await Promise.all([
      redis.zRange(keys.scored(subredditName), start, now, { by: 'score' }),
      redis.zRange(keys.flagged(subredditName), start, now, { by: 'score' }),
      redis.zRange(keys.feedback(subredditName), start, now, { by: 'score' }),
      getStoredRecommendation(redis, subredditName),
      redis.get(keys.dashboardPost(subredditName)),
      weeklySpendUsd(redis, subredditName, now),
    ]);

  const feedbackCounts = countFeedback(feedbackRows);

  return {
    subredditName,
    dashboardUrl: dashboardPostId
      ? redditPostUrl(subredditName, dashboardPostId)
      : `https://www.reddit.com/r/${subredditName}/`,
    currentThreshold: cfg.flagThreshold,
    scoredCount: scoredRows.length,
    flaggedCount: flaggedRows.length,
    flagRate: scoredRows.length > 0 ? flaggedRows.length / scoredRows.length : 0,
    confirmedAiCount: feedbackCounts.yes,
    rejectedAiCount: feedbackCounts.no,
    precision:
      feedbackCounts.yes + feedbackCounts.no > 0
        ? feedbackCounts.yes / (feedbackCounts.yes + feedbackCounts.no)
        : null,
    llmSpendUsd: spendUsd,
    llmBudgetUsd: cfg.dailyBudgetUSD * 7,
    recommendation: storedRecommendation
      ? {
          current: storedRecommendation.recommendation.current,
          recommended: storedRecommendation.recommendation.recommended,
          reason: storedRecommendation.recommendation.reason,
          evidenceCount: storedRecommendation.recommendation.evidenceCount,
        }
      : null,
    topOffenders: await topOffendersFromFlags(redis, flaggedRows),
  };
}

export function buildWeeklyDigestBody(stats: WeeklyDigestStats): string {
  const lines = [
    `Here is the Lighthouse weekly digest for r/${stats.subredditName}.`,
    '',
    'Last 7 days:',
    `- Items scored: ${stats.scoredCount}`,
    `- Items flagged: ${stats.flaggedCount} (${formatPercent(stats.flagRate)} flag rate)`,
    `- Confirmed AI by mods: ${stats.confirmedAiCount}`,
    `- Precision from mod feedback: ${formatNullablePercent(stats.precision)}`,
    `- LLM spend: ${formatCurrency(stats.llmSpendUsd)} of ${formatCurrency(stats.llmBudgetUsd)} weekly budget`,
    '',
    'Calibration:',
    calibrationLine(stats),
    '',
    'Top offenders this week:',
    ...topOffenderLines(stats.topOffenders),
    '',
    `[Open the Lighthouse dashboard](${stats.dashboardUrl})`,
  ];

  return `${lines.join('\n')}\n`;
}

async function topOffendersFromFlags(
  redis: Pick<WeeklyDigestRedis, 'get'>,
  flaggedRows: ZRow[],
): Promise<WeeklyDigestTopOffender[]> {
  const counts = new Map<string, WeeklyDigestTopOffender>();

  for (const row of flaggedRows) {
    const verdict = await getVerdict(redis, row.member);
    if (!verdict) {
      continue;
    }

    const authorId = verdict.authorId || verdict.authorName || 'unknown';
    const authorName = verdict.authorName || verdict.authorId || 'unknown';
    const existing = counts.get(authorId);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(authorId, { authorId, authorName, count: 1 });
    }
  }

  return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 3);
}

function countFeedback(rows: ZRow[]): { yes: number; no: number; unsure: number } {
  const counts = { yes: 0, no: 0, unsure: 0 };
  for (const row of rows) {
    const feedback = parseFeedback(row.member);
    if (feedback === 'YES') {
      counts.yes += 1;
    } else if (feedback === 'NO') {
      counts.no += 1;
    } else if (feedback === 'UNSURE') {
      counts.unsure += 1;
    }
  }

  return counts;
}

function parseFeedback(input: string): 'YES' | 'NO' | 'UNSURE' | null {
  try {
    const parsed = JSON.parse(input) as { feedback?: unknown };
    return parsed.feedback === 'YES' || parsed.feedback === 'NO' || parsed.feedback === 'UNSURE'
      ? parsed.feedback
      : null;
  } catch {
    return null;
  }
}

async function weeklySpendUsd(
  redis: Pick<WeeklyDigestRedis, 'get'>,
  subredditName: string,
  now: number,
): Promise<number> {
  const days = new Set<string>();
  for (let i = 0; i < 7; i += 1) {
    days.add(todayUtc(new Date(now - i * 24 * 60 * 60 * 1000)));
  }

  let total = 0;
  for (const day of days) {
    total += Number(await redis.get(keys.budget(subredditName, day))) || 0;
  }

  return total / MICROCENTS_PER_USD;
}

async function recordDigestSkip(
  redis: WeeklyDigestRedis,
  subredditName: string,
  reason: 'disabled' | 'recently_sent',
  actor: string | undefined,
  now: number,
  meta: Record<string, unknown> = {},
): Promise<void> {
  await appendAudit(redis, subredditName, {
    type: 'WEEKLY_DIGEST_SKIPPED',
    ts: now,
    actor: actor ?? 'system',
    meta: {
      reason,
      ...meta,
    },
  });
}

function calibrationLine(stats: WeeklyDigestStats): string {
  if (!stats.recommendation) {
    return `- Current threshold: ${stats.currentThreshold.toFixed(2)}. No recommendation has been computed yet.`;
  }
  if (stats.recommendation.recommended === null) {
    return `- Current threshold: ${stats.recommendation.current.toFixed(2)}. No threshold change recommended yet (${stats.recommendation.evidenceCount} feedback events).`;
  }

  return `- Recommended threshold: ${stats.recommendation.recommended.toFixed(2)} (currently ${stats.recommendation.current.toFixed(2)}). Reason: ${stats.recommendation.reason}.`;
}

function topOffenderLines(topOffenders: WeeklyDigestTopOffender[]): string[] {
  if (topOffenders.length === 0) {
    return ['- No repeat offenders this week.'];
  }

  return topOffenders.map(
    (offender) => `- u/${offender.authorName}: ${offender.count} high-confidence flags`,
  );
}

function numberOrUndefined(input: string | null | undefined): number | undefined {
  const parsed = Number(input);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function formatPercent(input: number): string {
  return `${Math.round(input * 1000) / 10}%`;
}

function formatNullablePercent(input: number | null): string {
  return input === null ? 'not enough feedback yet' : formatPercent(input);
}

function formatCurrency(input: number): string {
  return `$${roundCurrency(input).toFixed(2)}`;
}

function roundCurrency(input: number): number {
  return Math.round(input * 100) / 100;
}
