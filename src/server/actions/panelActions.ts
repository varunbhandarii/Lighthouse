import type { VerdictRecord } from '../storage/verdicts';
import { renderRemovalReasonMessage } from '../copy/removal-reasons';

export type ModeratorFeedback = 'YES' | 'NO' | 'UNSURE';

export interface FeedbackEntry {
  contentId: string;
  moderator: string;
  feedback: ModeratorFeedback;
  pAi: number;
  weightsVersion: string;
  promptVersion?: string;
  ts: number;
}

export interface RemovalReasonView {
  id: string;
  title: string;
  message: string;
  aiRelated: boolean;
}

export type ModeratorActionKind = 'remove' | 'approve' | 'mod-note';

export interface FriendlyActionError {
  status: 'ok' | 'error';
  message: string;
}

export function buildFeedbackEntry(input: {
  verdict: VerdictRecord;
  moderator: string;
  feedback: ModeratorFeedback;
  ts: number;
}): FeedbackEntry {
  const entry: FeedbackEntry = {
    contentId: input.verdict.contentId,
    moderator: input.moderator,
    feedback: input.feedback,
    pAi: input.verdict.pAi,
    weightsVersion: input.verdict.weightsVersion,
    ts: input.ts,
  };

  if (input.verdict.promptVersion) {
    entry.promptVersion = input.verdict.promptVersion;
  }

  return entry;
}

export function feedbackSeenField(input: {
  contentId: string;
  moderator: string;
  feedback: ModeratorFeedback;
}): string {
  return `${input.contentId}:${input.moderator.toLowerCase()}:${input.feedback}`;
}

export function isModeratorFeedback(input: unknown): input is ModeratorFeedback {
  return input === 'YES' || input === 'NO' || input === 'UNSURE';
}

export function normalizeRemovalReasons(
  reasons: Array<{ id: string; title: string; message: string }>,
): RemovalReasonView[] {
  return reasons
    .map((reason) => ({
      id: reason.id,
      title: reason.title,
      message: reason.message,
      aiRelated: isAiRelatedRemovalReason(reason),
    }))
    .sort((left, right) => Number(right.aiRelated) - Number(left.aiRelated));
}

export function defaultRemovalReasonId(reasons: RemovalReasonView[]): string {
  return reasons.find((reason) => reason.aiRelated)?.id ?? reasons[0]?.id ?? '';
}

export function buildRemovalModNote(verdict: VerdictRecord): string {
  return truncateForRemovalNote(
    `Lighthouse pAI ${Math.round(verdict.pAi * 100)}%, ${verdict.stage}, ${verdict.contentId}`,
  );
}

export function removalReasonPreview(
  reason: { message: string },
  kind: 'post' | 'comment',
): string {
  return renderRemovalReasonMessage(reason.message, kind);
}

export function buildUserModNote(verdict: VerdictRecord): string {
  const model = verdict.model ?? 'stage1-only';
  return `Lighthouse: p(AI)=${verdict.pAi.toFixed(2)} on ${verdict.contentId} (weights ${verdict.weightsVersion}, model ${model})`;
}

export function isThingId(input: unknown): input is `t1_${string}` | `t3_${string}` {
  return typeof input === 'string' && (input.startsWith('t1_') || input.startsWith('t3_'));
}

export function classifyModeratorActionError(
  error: unknown,
  action: ModeratorActionKind,
): FriendlyActionError {
  const text = errorText(error);

  if (/ITEM_REMOVED|already\s+removed|removed\s+already|previously\s+removed/i.test(text)) {
    return {
      status: action === 'remove' ? 'ok' : 'error',
      message:
        action === 'remove'
          ? 'This item was already removed.'
          : 'This item was already removed. The note may need to be added from Reddit mod tools.',
    };
  }

  if (/LOCKED|thread\s+locked/i.test(text)) {
    return {
      status: 'error',
      message: 'This thread is locked. The item may need to be handled from Reddit mod tools.',
    };
  }

  if (/INVALID_ARGUMENT|NOT_FOUND|404|deleted/i.test(text)) {
    return {
      status: 'error',
      message: 'Reddit could not find a valid target for that action.',
    };
  }

  return {
    status: 'error',
    message: 'Reddit returned an error. This may have already been moderated.',
  };
}

function isAiRelatedRemovalReason(reason: { title: string; message: string }): boolean {
  return /\b(ai|llm|bot|automated|generated|synthetic)\b/i.test(
    `${reason.title} ${reason.message}`,
  );
}

function truncateForRemovalNote(input: string): string {
  return input.length > 100 ? input.slice(0, 97).trimEnd() + '...' : input;
}

function errorText(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name} ${error.message}`;
  }

  if (typeof error === 'object' && error !== null) {
    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }

  return String(error);
}
