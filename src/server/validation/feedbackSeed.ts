import { buildFeedbackEntry, feedbackSeenField } from '../actions/panelActions';
import { bumpPosteriorsForFeedback } from '../calibration/posterior';
import { recordDashboardVerdict } from '../dashboard/metrics';
import { appendAudit } from '../storage/audit';
import { keys } from '../storage/keys';
import { putVerdict } from '../storage/verdicts';

import type { ModeratorFeedback } from '../actions/panelActions';
import type { VerdictRecord } from '../storage/verdicts';

const DEFAULT_SEED_COUNT = 80;
const MIN_SEED_COUNT = 60;
const MAX_SEED_COUNT = 80;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface FeedbackSeedRecord {
  contentId: `t3_${string}`;
  authorId: string;
  authorName: string;
  pAi: number;
  feedback: ModeratorFeedback;
  ts: number;
  title: string;
  body: string;
}

export interface FeedbackSeedSummary {
  subredditName: string;
  generated: number;
  feedbackEvents: number;
  verdicts: number;
  posteriorUpdates: number;
  flaggedCount: number;
  highConfidenceCount: number;
  borderlineCount: number;
  yesCount: number;
  noCount: number;
  unsureCount: number;
  topAuthors: Array<{ authorName: string; count: number }>;
}

export interface FeedbackSeedOptions {
  count?: number;
  flagThreshold?: number;
  moderator?: string;
  now?: number;
}

interface FeedbackSeedRedis {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
  hGetAll(key: string): Promise<Record<string, string> | undefined>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<unknown>;
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hIncrBy(key: string, field: string, increment: number): Promise<number>;
  zAdd(key: string, member: { member: string; score: number }): Promise<unknown>;
  zIncrBy(key: string, member: string, value: number): Promise<unknown>;
  zCard(key: string): Promise<number>;
  zRemRangeByRank(key: string, start: number, stop: number): Promise<unknown>;
  zRemRangeByScore(key: string, min: number, max: number): Promise<unknown>;
}

export function buildFeedbackSeedPlan(
  subredditName: string,
  options: FeedbackSeedOptions = {},
): FeedbackSeedRecord[] {
  const count = boundedCount(options.count ?? DEFAULT_SEED_COUNT);
  const now = options.now ?? Date.now();
  const records: FeedbackSeedRecord[] = [];
  const highCount = Math.round(count * 0.65);

  for (let i = 0; i < count; i += 1) {
    const highConfidence = i < highCount;
    const pAi = highConfidence ? highScore(i) : borderlineScore(i - highCount);
    const feedback = highConfidence ? highConfidenceFeedback(i) : borderlineFeedback(i - highCount);
    const authorIndex = i % 8;
    const contentId = `t3_lhseed${(i + 1).toString(36)}` as const;

    records.push({
      contentId,
      authorId: `seed_author_${authorIndex + 1}`,
      authorName: `lighthouse-seed-${authorIndex + 1}`,
      pAi,
      feedback,
      ts: now - Math.floor((i / count) * WEEK_MS),
      title: `[LH:validation:${i + 1}] ${seedTitle(i, highConfidence)}`,
      body: seedBody(subredditName, i, highConfidence),
    });
  }

  return records;
}

export async function seedValidationFeedback(
  redis: FeedbackSeedRedis,
  subredditName: string,
  options: FeedbackSeedOptions = {},
): Promise<FeedbackSeedSummary> {
  const moderator = options.moderator ?? 'validation-seed';
  const flagThreshold = options.flagThreshold ?? 0.65;
  const records = buildFeedbackSeedPlan(subredditName, options);
  const authorCounts = new Map<string, number>();
  let posteriorUpdates = 0;
  let flaggedCount = 0;

  for (const record of records) {
    const verdict = verdictFromSeed(subredditName, record);
    await putVerdict(redis, verdict);
    await recordDashboardVerdict(redis, subredditName, verdict, flagThreshold, options.now);
    if (record.pAi >= flagThreshold) {
      flaggedCount += 1;
      authorCounts.set(record.authorName, (authorCounts.get(record.authorName) ?? 0) + 1);
    }

    const entry = buildFeedbackEntry({
      verdict,
      moderator,
      feedback: record.feedback,
      ts: record.ts,
    });
    await redis.hSetNX(
      keys.feedbackSeen(subredditName),
      feedbackSeenField({
        contentId: record.contentId,
        moderator,
        feedback: record.feedback,
      }),
      String(record.ts),
    );
    await redis.zAdd(keys.feedback(subredditName), {
      member: JSON.stringify(entry),
      score: entry.ts,
    });
    posteriorUpdates += (
      await bumpPosteriorsForFeedback(redis, subredditName, record.pAi, record.feedback, record.ts)
    ).length;
    await appendAudit(redis, subredditName, {
      type: 'FEEDBACK',
      actor: `u/${moderator}`,
      contentId: record.contentId,
      ts: record.ts,
      meta: {
        feedback: record.feedback,
        pAi: record.pAi,
        source: 'validation-seed',
      },
    });
  }

  return {
    subredditName,
    generated: records.length,
    feedbackEvents: records.length,
    verdicts: records.length,
    posteriorUpdates,
    flaggedCount,
    highConfidenceCount: records.filter((record) => record.pAi >= 0.85).length,
    borderlineCount: records.filter((record) => record.pAi >= 0.65 && record.pAi < 0.85).length,
    yesCount: records.filter((record) => record.feedback === 'YES').length,
    noCount: records.filter((record) => record.feedback === 'NO').length,
    unsureCount: records.filter((record) => record.feedback === 'UNSURE').length,
    topAuthors: [...authorCounts.entries()]
      .map(([authorName, count]) => ({ authorName, count }))
      .sort((left, right) => right.count - left.count)
      .slice(0, 3),
  };
}

function verdictFromSeed(subredditName: string, record: FeedbackSeedRecord): VerdictRecord {
  return {
    contentId: record.contentId,
    authorId: record.authorId,
    authorName: record.authorName,
    pAi: record.pAi,
    stage: record.pAi < 0.85 ? 'STAGE_1_2' : 'STAGE_1',
    scoreStage1: record.pAi,
    scoreStage2: record.pAi < 0.85 ? Math.min(0.95, record.pAi + 0.04) : undefined,
    evidence: [
      record.pAi >= 0.85
        ? 'Highly regular structure and generic moderation framing.'
        : 'Borderline wording with mixed personal and template-like signals.',
    ],
    weightsVersion: 'w1.0',
    promptVersion: record.pAi < 0.85 ? 'stage2_v1' : undefined,
    model: record.pAi < 0.85 ? 'gemini-2.5-flash' : 'stage1-only',
    costUsd: record.pAi < 0.85 ? 0.0004 : 0,
    ts: record.ts,
    permalink: `https://www.reddit.com/r/${subredditName}/comments/${record.contentId.replace(/^t3_/, '')}`,
    createdAt: record.ts,
    features: [
      {
        id: 'paragraph_parallelism',
        label: 'Paragraph Parallelism',
        score: Math.min(1, record.pAi + 0.05),
        raw: Math.min(1, record.pAi + 0.05),
        weight: 1.33,
        contribution: Math.round(record.pAi * 133) / 100,
      },
    ],
  };
}

function highConfidenceFeedback(index: number): ModeratorFeedback {
  if (index % 10 === 0) {
    return 'NO';
  }
  if (index % 5 === 0) {
    return 'UNSURE';
  }

  return 'YES';
}

function borderlineFeedback(index: number): ModeratorFeedback {
  return index % 10 < 3 ? 'NO' : 'YES';
}

function highScore(index: number): number {
  return roundScore(0.86 + ((index * 7) % 13) / 100);
}

function borderlineScore(index: number): number {
  return roundScore(0.66 + ((index * 5) % 18) / 100);
}

function seedTitle(index: number, highConfidence: boolean): string {
  const titles = highConfidence
    ? [
        'Why digital literacy needs a yearly curriculum',
        'A structured proposal for handling AI-looking comments',
        'Community guidelines for repeated low-effort replies',
      ]
    : [
        'Question about a borderline moderation pattern',
        'Mixed signals in a long community reply',
        'Unsure how to classify this discussion style',
      ];

  return titles[index % titles.length]!;
}

function seedBody(subredditName: string, index: number, highConfidence: boolean): string {
  const base = highConfidence
    ? 'It is important to recognize that online communities benefit from clear, proactive, and scalable moderation workflows. First, consistent standards reduce ambiguity. Second, lightweight review processes help moderators preserve context without creating unnecessary friction. Finally, transparent feedback loops make the system more adaptive over time.'
    : 'I am not totally sure how to read this one. Parts of the comment sound normal for a community thread, but parts also repeat the same framing in a way that feels unusually polished. I would probably mark it for review rather than remove it immediately.';

  return `${base}\n\nSeed ${index + 1} for r/${subredditName}.`;
}

function boundedCount(count: number): number {
  if (!Number.isFinite(count)) {
    return DEFAULT_SEED_COUNT;
  }

  return Math.max(MIN_SEED_COUNT, Math.min(MAX_SEED_COUNT, Math.floor(count)));
}

function roundScore(value: number): number {
  return Math.round(value * 1000) / 1000;
}
