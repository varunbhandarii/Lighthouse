import { SUGGESTED_REASONS } from '../copy/removal-reasons';
import { keys } from '../storage/keys';
import { appendAudit } from '../storage/audit';

const DISMISS_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export interface RemovalReasonRecord {
  id: string;
  title: string;
  message: string;
}

export interface RemovalReasonRedis {
  get(key: string): Promise<string | undefined | null>;
  set(key: string, value: string, options?: { expiration?: Date }): Promise<unknown>;
  zAdd(key: string, member: { member: string; score: number }): Promise<unknown>;
  zCard(key: string): Promise<number>;
  zRemRangeByRank(key: string, start: number, stop: number): Promise<unknown>;
}

export interface RemovalReasonReddit {
  getSubredditRemovalReasons(subredditName: string): Promise<RemovalReasonRecord[]>;
  addSubredditRemovalReason(
    subredditName: string,
    options: { title: string; message: string },
  ): Promise<string>;
}

export interface RemovalReasonPrompt {
  templates: typeof SUGGESTED_REASONS;
}

export async function getRemovalReasonPrompt(input: {
  redis: Pick<RemovalReasonRedis, 'get'>;
  reddit: Pick<RemovalReasonReddit, 'getSubredditRemovalReasons'>;
  subredditName: string;
}): Promise<RemovalReasonPrompt | null> {
  const dismissed = await input.redis.get(keys.removalReasonDismissed(input.subredditName));
  if (dismissed) {
    return null;
  }

  const reasons = await input.reddit.getSubredditRemovalReasons(input.subredditName);
  return hasSuggestedReasons(reasons) ? null : { templates: SUGGESTED_REASONS };
}

export async function dismissRemovalReasonPrompt(
  redis: Pick<RemovalReasonRedis, 'set'>,
  subredditName: string,
  now = Date.now(),
): Promise<void> {
  await redis.set(keys.removalReasonDismissed(subredditName), String(now), {
    expiration: new Date(now + DISMISS_TTL_MS),
  });
}

export async function installSuggestedRemovalReasons(input: {
  redis: Pick<RemovalReasonRedis, 'zAdd' | 'zCard' | 'zRemRangeByRank'>;
  reddit: RemovalReasonReddit;
  subredditName: string;
  actor: string;
  now?: number;
}): Promise<{ installed: Array<{ title: string; id: string }>; skipped: string[] }> {
  const now = input.now ?? Date.now();
  const existing = await input.reddit.getSubredditRemovalReasons(input.subredditName);
  const existingTitles = new Set(existing.map((reason) => normalizeTitle(reason.title)));
  const installed: Array<{ title: string; id: string }> = [];
  const skipped: string[] = [];

  for (const reason of SUGGESTED_REASONS) {
    if (existingTitles.has(normalizeTitle(reason.title))) {
      skipped.push(reason.title);
      continue;
    }

    const id = await input.reddit.addSubredditRemovalReason(input.subredditName, reason);
    installed.push({ title: reason.title, id });
    existingTitles.add(normalizeTitle(reason.title));
  }

  if (installed.length > 0) {
    await appendAudit(input.redis, input.subredditName, {
      type: 'REASON_INSTALLED',
      actor: input.actor,
      ts: now,
      meta: {
        titles: installed.map((reason) => reason.title),
        ids: installed.map((reason) => reason.id),
      },
    });
  }

  return { installed, skipped };
}

export function hasSuggestedReasons(reasons: RemovalReasonRecord[]): boolean {
  const titles = new Set(reasons.map((reason) => normalizeTitle(reason.title)));
  return SUGGESTED_REASONS.some((reason) => titles.has(normalizeTitle(reason.title)));
}

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase();
}
