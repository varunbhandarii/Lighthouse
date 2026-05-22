import { context, reddit, redis, settings } from '@devvit/web/server';
import { maybeCreateAutoModNote } from '../actions/autoModNotes';
import { score } from '../detection/stage1/pipeline';
import { DEFAULT_STAGE1_WEIGHTS } from '../detection/stage1/weights';
import { recordDashboardVerdict } from '../dashboard/metrics';
import { effectiveSettingsSource, getEffectiveSettings } from '../settings/effective';
import { getVerdict, putVerdict } from '../storage/verdicts';
import type { VerdictRecord, VerdictStage } from '../storage/verdicts';

const INTERNAL_AUTHORS = new Set(['lighthouse-lh']);

export async function handlePostSubmit(input: unknown): Promise<void> {
  const started = now();
  const post = readRecord(input, 'post');
  const author = readRecord(input, 'author');
  const contentId = readString(post, 'id');
  const authorName = readString(author, 'name');
  const authorId = readString(author, 'id') ?? authorName ?? 'unknown';
  const title = readString(post, 'title') ?? '';
  const body = firstString(post, ['selftext', 'body', 'text']) ?? '';
  const isLiveTestPost = title.startsWith('[LH:');
  const text = isLiveTestPost
    ? body
    : [title, body].filter((part) => part.trim().length > 0).join('\n\n');

  console.log(
    '[Lighthouse] PostSubmit',
    JSON.stringify({
      id: contentId,
      author: authorName,
      title: title.slice(0, 40),
    }),
  );

  if (!contentId) {
    return;
  }

  await scoreAndPersist({
    contentId,
    authorId,
    authorName,
    allowInternalAuthor: isLiveTestPost,
    text,
    kind: 'post',
    started,
  });
}

async function scoreAndPersist(input: {
  contentId: string;
  authorId: string;
  authorName?: string;
  allowInternalAuthor?: boolean;
  text: string;
  kind: 'post';
  started: number;
}): Promise<void> {
  const existing = await getVerdict(redis, input.contentId);
  if (existing) {
    console.log(
      '[Lighthouse] verdict skipped',
      JSON.stringify({ id: input.contentId, reason: 'duplicate' }),
    );
    return;
  }

  if (
    !input.allowInternalAuthor &&
    input.authorName &&
    INTERNAL_AUTHORS.has(input.authorName.toLowerCase())
  ) {
    await persistSkipped(input, 'SKIPPED_MOD_AUTHOR');
    return;
  }

  const cfg = await currentSettings();
  if (input.text.trim().length < cfg.minBodyLength) {
    await persistSkipped(input, 'SKIPPED_TOO_SHORT');
    return;
  }

  const verdict = await score(input.text, {
    redis,
    settings: context.subredditName
      ? effectiveSettingsSource(redis, settings, context.subredditName)
      : settings,
    subredditName: context.subredditName,
    kind: input.kind,
  });
  const record: VerdictRecord = {
    contentId: input.contentId,
    authorId: input.authorId,
    authorName: input.authorName,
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
  await recordDashboardVerdict(redis, context.subredditName, record, cfg.flagThreshold);
  await maybeCreateAutoModNote({
    redis,
    reddit,
    subredditName: context.subredditName,
    verdict: record,
    threshold: cfg.autoModNoteAt,
  })
    .then((result) => {
      if (result.status === 'created') {
        console.log('[Lighthouse] auto mod note added', JSON.stringify({ id: input.contentId }));
      }
    })
    .catch((error) => {
      console.warn('[Lighthouse] auto mod note failed', safeErrorMessage(error));
    });

  logPersisted(input.contentId, verdict.stage, verdict.pAi, verdict.weightsVersion, input.started);
}

async function persistSkipped(
  input: {
    contentId: string;
    authorId: string;
    authorName?: string;
    started: number;
  },
  stage: Extract<VerdictStage, 'SKIPPED_TOO_SHORT' | 'SKIPPED_MOD_AUTHOR'>,
): Promise<void> {
  const verdict: VerdictRecord = {
    contentId: input.contentId,
    authorId: input.authorId,
    authorName: input.authorName,
    pAi: 0,
    stage,
    scoreStage1: 0,
    evidence: [],
    weightsVersion: DEFAULT_STAGE1_WEIGHTS.version,
    ts: Date.now(),
  };

  await putVerdict(redis, verdict);
  logPersisted(input.contentId, stage, 0, verdict.weightsVersion, input.started);
}

function logPersisted(
  contentId: string,
  stage: VerdictStage,
  pAi: number,
  weightsVersion: string,
  started: number,
): void {
  console.log(
    '[Lighthouse] verdict persisted',
    JSON.stringify({
      id: contentId,
      stage,
      pAi: Number(pAi.toFixed(3)),
      weightsVersion,
      latencyMs: Number((now() - started).toFixed(3)),
    }),
  );
}

async function currentSettings(): Promise<{
  flagThreshold: number;
  autoModNoteAt: number;
  minBodyLength: number;
}> {
  if (!context.subredditName) {
    return { flagThreshold: 0.75, autoModNoteAt: 1, minBodyLength: 80 };
  }

  const cfg = await getEffectiveSettings(redis, settings, context.subredditName);
  return {
    flagThreshold: cfg.flagThreshold,
    autoModNoteAt: cfg.autoModNoteAt,
    minBodyLength: cfg.minBodyLength,
  };
}

function firstString(
  input: Record<string, unknown> | undefined,
  keys: string[],
): string | undefined {
  for (const key of keys) {
    const value = readString(input, key);
    if (value !== undefined) {
      return value;
    }
  }

  return undefined;
}

function readRecord(input: unknown, key: string): Record<string, unknown> | undefined {
  if (!isRecord(input)) {
    return undefined;
  }

  const value = input[key];
  return isRecord(value) ? value : undefined;
}

function readString(input: unknown, key: string): string | undefined {
  if (!isRecord(input)) {
    return undefined;
  }

  const value = input[key];
  return typeof value === 'string' ? value : undefined;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null;
}

function now(): number {
  return performance.now();
}

function safeErrorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 200);
}
