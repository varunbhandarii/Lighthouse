import { isThingId } from './panelActions';
import { keys } from '../storage/keys';
import { appendAudit } from '../storage/audit';

import type { VerdictRecord } from '../storage/verdicts';

const AUTO_MOD_NOTE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

interface AutoModNoteRedis {
  set(key: string, value: string, options?: { nx?: boolean; expiration?: Date }): Promise<unknown>;
  del(key: string): Promise<unknown>;
  zAdd(key: string, member: { member: string; score: number }): Promise<unknown>;
  zCard(key: string): Promise<number>;
  zRemRangeByRank(key: string, start: number, stop: number): Promise<unknown>;
}

interface AutoModNoteReddit {
  addModNote(options: {
    subreddit: string;
    user: string;
    label?: 'BOT_BAN';
    note: string;
    redditId: `t1_${string}` | `t3_${string}`;
  }): Promise<unknown>;
}

export type AutoModNoteResult =
  | { status: 'created'; key: string }
  | { status: 'skipped'; reason: 'below_threshold' | 'disabled' | 'missing_context' | 'duplicate' };

export async function maybeCreateAutoModNote(input: {
  redis: AutoModNoteRedis;
  reddit: AutoModNoteReddit;
  subredditName: string | undefined;
  verdict: VerdictRecord;
  threshold: number;
  calibrationVersion?: string;
  now?: number;
}): Promise<AutoModNoteResult> {
  const now = input.now ?? Date.now();
  if (input.threshold >= 1) {
    return { status: 'skipped', reason: 'disabled' };
  }
  if (input.verdict.pAi < input.threshold) {
    return { status: 'skipped', reason: 'below_threshold' };
  }
  if (!input.subredditName || !input.verdict.authorName || !isThingId(input.verdict.contentId)) {
    return { status: 'skipped', reason: 'missing_context' };
  }

  const key = keys.autoModNote(input.verdict.contentId);
  const claimed = await input.redis.set(key, String(now), {
    nx: true,
    expiration: new Date(now + AUTO_MOD_NOTE_TTL_MS),
  });
  if (!claimed) {
    return { status: 'skipped', reason: 'duplicate' };
  }

  try {
    await addModNoteWithFallback(input.reddit, {
      subreddit: input.subredditName,
      user: input.verdict.authorName,
      redditId: input.verdict.contentId,
      note: buildAutoModNote(input.verdict, input.calibrationVersion ?? 'v1'),
    });
  } catch (error) {
    await input.redis.del(key).catch(() => undefined);
    throw error;
  }

  await appendAudit(input.redis, input.subredditName, {
    type: 'AUTO_MOD_NOTE',
    contentId: input.verdict.contentId,
    ts: now,
    meta: {
      authorName: input.verdict.authorName,
      pAi: input.verdict.pAi,
      threshold: input.threshold,
      model: input.verdict.model ?? 'stage1-only',
      calibrationVersion: input.calibrationVersion ?? 'v1',
    },
  });

  return { status: 'created', key };
}

export function buildAutoModNote(verdict: VerdictRecord, calibrationVersion: string): string {
  return `Lighthouse: p(AI)=${verdict.pAi.toFixed(2)} on ${verdict.contentId} (cal ${calibrationVersion}, model ${verdict.model ?? 'stage1-only'})`;
}

async function addModNoteWithFallback(
  reddit: AutoModNoteReddit,
  options: {
    subreddit: string;
    user: string;
    redditId: `t1_${string}` | `t3_${string}`;
    note: string;
  },
): Promise<void> {
  try {
    await reddit.addModNote({ ...options, label: 'BOT_BAN' });
  } catch {
    await reddit.addModNote(options);
  }
}
