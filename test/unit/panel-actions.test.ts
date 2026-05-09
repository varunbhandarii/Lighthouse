import { describe, expect, it } from 'vitest';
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
  removalReasonPreview,
} from '../../src/server/actions/panelActions';
import type { VerdictRecord } from '../../src/server/storage/verdicts';

const verdict: VerdictRecord = {
  contentId: 't3_post',
  authorId: 't2_author',
  authorName: 'example_user',
  pAi: 0.87,
  stage: 'STAGE_1_2',
  scoreStage1: 0.78,
  scoreStage2: 0.91,
  routingReason: 'gray-zone',
  evidence: ['template-like phrasing'],
  weightsVersion: 'w1.0',
  promptVersion: 'stage2_v1',
  model: 'gemini-2.5-flash',
  costUsd: 0.001,
  ts: 1_700_000_000_000,
};

describe('panel actions', () => {
  it('builds feedback entries from stored verdicts', () => {
    expect(
      buildFeedbackEntry({
        verdict,
        moderator: 'ModUser',
        feedback: 'YES',
        ts: 123,
      }),
    ).toEqual({
      contentId: 't3_post',
      moderator: 'ModUser',
      feedback: 'YES',
      pAi: 0.87,
      weightsVersion: 'w1.0',
      promptVersion: 'stage2_v1',
      ts: 123,
    });
  });

  it('uses stable dedupe fields for repeated feedback clicks', () => {
    expect(feedbackSeenField({ contentId: 't3_post', moderator: 'MODUSER', feedback: 'NO' })).toBe(
      't3_post:moduser:NO',
    );
  });

  it('validates feedback and target ids', () => {
    expect(isModeratorFeedback('UNSURE')).toBe(true);
    expect(isModeratorFeedback('MAYBE')).toBe(false);
    expect(isThingId('t1_comment')).toBe(true);
    expect(isThingId('t5_subreddit')).toBe(false);
  });

  it('sorts AI-related removal reasons first and selects one by default', () => {
    const reasons = normalizeRemovalReasons([
      { id: 'general', title: 'Rule break', message: 'General removal.' },
      { id: 'ai', title: 'AI-generated content', message: 'Looks automated.' },
    ]);

    expect(reasons.map((reason) => reason.id)).toEqual(['ai', 'general']);
    expect(defaultRemovalReasonId(reasons)).toBe('ai');
  });

  it('formats removal and user mod notes', () => {
    expect(buildRemovalModNote(verdict)).toContain('Lighthouse pAI 87%');
    expect(
      buildRemovalModNote({ ...verdict, contentId: 't3_' + 'x'.repeat(180) }).length,
    ).toBeLessThanOrEqual(100);
    expect(buildUserModNote(verdict)).toBe(
      'Lighthouse: p(AI)=0.87 on t3_post (weights w1.0, model gemini-2.5-flash)',
    );
  });

  it('renders the removal reason kind placeholder', () => {
    expect(removalReasonPreview({ message: 'Your {kind} was removed.' }, 'comment')).toBe(
      'Your comment was removed.',
    );
  });

  it('maps known Reddit action errors to moderator-friendly messages', () => {
    expect(classifyModeratorActionError(new Error('ITEM_REMOVED'), 'remove')).toEqual({
      status: 'ok',
      message: 'This item was already removed.',
    });

    expect(classifyModeratorActionError(new Error('INVALID_ARGUMENT'), 'mod-note')).toEqual({
      status: 'error',
      message: 'Reddit could not find a valid target for that action.',
    });

    expect(classifyModeratorActionError(new Error('thread locked'), 'remove')).toEqual({
      status: 'error',
      message: 'This thread is locked. The item may need to be handled from Reddit mod tools.',
    });

    expect(classifyModeratorActionError(new Error('opaque upstream failure'), 'approve')).toEqual({
      status: 'error',
      message: 'Reddit returned an error. This may have already been moderated.',
    });
  });
});
