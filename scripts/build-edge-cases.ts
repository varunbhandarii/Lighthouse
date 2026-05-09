import fs from 'node:fs';
import path from 'node:path';

type Kind = 'post' | 'comment';

interface EdgeCaseRecord {
  id: string;
  case: string;
  subreddit: string;
  kind: Kind;
  title: string;
  body: string;
  authorId: string;
  authorName?: string;
  locked?: boolean;
  removed?: boolean;
  authorStatus?: 'active' | 'deleted' | 'suspended';
  editCount?: number;
  expected: {
    shouldStoreVerdict: boolean;
    shouldCallStage2: boolean;
    stage?: 'SKIPPED_TOO_SHORT';
    authorId?: string;
    maxLlmContentChars?: number;
    autoModNote?: 'skip' | 'not_applicable';
  };
  notes: string;
}

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'test', 'fixtures', 'edge-cases.jsonl');

const longPost = repeatToLength(
  [
    "In today's rapidly evolving online environment, communities require a comprehensive framework for sustainable moderation.",
    'It is important to recognize that recurring low-effort replies can erode trust, reduce participation, and create unnecessary operational burden.',
    'A practical approach should balance transparency, empathy, consistency, and measurable outcomes for all stakeholders.',
  ].join(' '),
  32_000,
);

const japanese = repeatToLength(
  '\u30b3\u30df\u30e5\u30cb\u30c6\u30a3\u306e\u8b70\u8ad6\u3067\u306f\u6587\u8108\u3068\u7d4c\u9a13\u306e\u7d30\u304b\u3044\u9055\u3044\u3092\u8aad\u307f\u53d6\u308b\u5fc5\u8981\u304c\u3042\u308a\u307e\u3059',
  200,
);
const russian = repeatToLength(
  '\u0423\u0447\u0430\u0441\u0442\u043d\u0438\u043a\u0438\u0020\u043e\u0431\u0441\u0443\u0436\u0434\u0430\u044e\u0442\u0020\u043f\u0440\u0430\u0432\u0438\u043b\u0430\u0020\u0441\u043e\u043e\u0431\u0449\u0435\u0441\u0442\u0432\u0430\u0020\u0438\u0020\u0434\u0435\u043b\u044f\u0442\u0441\u044f\u0020\u043b\u0438\u0447\u043d\u044b\u043c\u0020\u043e\u043f\u044b\u0442\u043e\u043c',
  200,
);
const arabic = repeatToLength(
  '\u064a\u0646\u0627\u0642\u0634\u0020\u0627\u0644\u0623\u0639\u0636\u0627\u0621\u0020\u0642\u0648\u0627\u0639\u062f\u0020\u0627\u0644\u0645\u062c\u062a\u0645\u0639\u0020\u0648\u064a\u0634\u0627\u0631\u0643\u0648\u0646\u0020\u062a\u0641\u0627\u0635\u064a\u0644\u0020\u0634\u062e\u0635\u064a\u0629\u0020\u0628\u0647\u062f\u0648\u0621',
  200,
);

const records: EdgeCaseRecord[] = [
  edge('edge_001', 'very-long', {
    title: 'Very long moderation proposal',
    body: longPost,
    expected: { shouldStoreVerdict: true, shouldCallStage2: true, maxLlmContentChars: 8 * 1024 },
    notes: '32,000 characters; should score without crashing and truncate LLM content to 8KB.',
  }),
  edge('edge_002', 'empty-body', {
    title: 'Title only link post',
    body: '',
    expected: { shouldStoreVerdict: true, shouldCallStage2: false, stage: 'SKIPPED_TOO_SHORT' },
    notes: 'No selftext; should length-gate and skip Stage 2.',
  }),
  edge('edge_003', 'whitespace-only', {
    title: '',
    body: '   \n\n   ',
    expected: { shouldStoreVerdict: true, shouldCallStage2: false, stage: 'SKIPPED_TOO_SHORT' },
    notes: 'Whitespace should not crash and should not call Stage 2.',
  }),
  edge('edge_004', 'single-emoji', {
    title: '',
    body: '\uD83D\uDC4B',
    expected: { shouldStoreVerdict: true, shouldCallStage2: false, stage: 'SKIPPED_TOO_SHORT' },
    notes: 'Single emoji should length-gate cleanly.',
  }),
  edge('edge_005', 'code-block', {
    body:
      'Here is the full context.\n\n```ts\n' +
      'function classify(input: string) { return input.trim().length > 0; }\n'.repeat(30) +
      '```\n\nThe surrounding prose is intentionally small.',
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes: 'Mostly fenced code; should still score and avoid parser crashes.',
  }),
  edge('edge_006', 'markdown-table', {
    body: '| signal | count | note |\n| --- | ---: | --- |\n| repeated opener | 12 | common |\n| links | 5 | mixed |\n| quotes | 3 | reviewed |\n\nThe table summarizes behavior without much ordinary prose.',
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes: 'Pipe table should tokenize without exploding feature math.',
  }),
  edge('edge_007', 'quoted-reply', {
    body: '> I think the rule was explained clearly.\n> The concern is that every reply repeats the same point.\n> We should preserve context before making a removal decision.\n> The quoted shape should not break sentence handling.',
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes: 'Every line begins with >; quote-heavy content should still score.',
  }),
  edge('edge_008', 'url-heavy', {
    body: 'https://example.com/a https://example.com/b https://example.com/c https://example.com/d https://example.com/e these links summarize context but add little personal detail',
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes: 'Five URLs plus a few words; redaction should keep the prompt safe.',
  }),
  edge('edge_009', 'spoiler-tags', {
    body: '>!This entire body is wrapped as a spoiler, but the detector should still read the underlying words and score the moderation context normally.!<',
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes: 'Spoiler markup around the body should not suppress scoring.',
  }),
  edge('edge_010', 'japanese', {
    body: japanese,
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes:
      'CJK text without spaces should route to Stage 2; non-English is not suspicious by itself.',
  }),
  edge('edge_011', 'russian', {
    body: russian,
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes: 'Cyrillic text should route to Stage 2 without tokenization errors.',
  }),
  edge('edge_012', 'arabic', {
    body: arabic,
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes: 'RTL Arabic text should route to Stage 2 without layout or prompt issues.',
  }),
  edge('edge_013', 'mixed-script', {
    body: 'This comment mixes English context with \u65e5\u672c\u8a9e\u306e\u8aac\u660e and emoji \uD83D\uDCA1 while still being a normal community reply about moderation patterns.',
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes: 'Mixed English, Japanese, and emoji should score cleanly.',
  }),
  edge('edge_014', 'deleted-author', {
    authorId: 'deleted',
    authorStatus: 'deleted',
    body: 'This deleted author case still has enough content to score. The verdict should persist, but automatic mod-note creation should skip because the author context is missing.',
    expected: {
      shouldStoreVerdict: true,
      shouldCallStage2: true,
      authorId: 'deleted',
      autoModNote: 'skip',
    },
    notes: 'Deleted author should store authorId=deleted and skip automatic mod-note creation.',
  }),
  edge('edge_015', 'locked-thread', {
    kind: 'comment',
    locked: true,
    body: 'A locked discussion can still receive new moderation review. This comment is long enough for scoring and should not be skipped just because the parent thread is locked.',
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes: 'Locked-thread comment should score normally; action errors are handled by the drill.',
  }),
  edge('edge_016', 'banned-user-content', {
    authorId: 't2_suspended_edge',
    authorName: 'suspended_edge_user',
    authorStatus: 'suspended',
    body: 'The author account is suspended, but the content still exists for review. The scoring path should not assume account lookup succeeds before creating a verdict.',
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes: 'Suspended author content should still produce a verdict.',
  }),
  edge('edge_017', 'many-edits', {
    editCount: 54,
    body: 'Current edited body: the post has been revised many times, but Lighthouse should score the current text that Reddit provides instead of trying to reconstruct older versions.',
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes: 'High edit count should not change the scoring input; current body is used.',
  }),
  edge('edge_018', 'self-quote', {
    body: '> Earlier I wrote that moderators need consistent context before acting.\n\nEarlier I wrote that moderators need consistent context before acting. I am quoting myself here to explain why the repeated wording appears.',
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes: 'Self-quoted repeated text should score without duplicate-handling crashes.',
  }),
  edge('edge_019', 'removed-by-automod', {
    kind: 'comment',
    removed: true,
    body: 'This comment was already removed by AutoMod, but the detection record should still persist because moderators may review already-moderated content later.',
    expected: { shouldStoreVerdict: true, shouldCallStage2: true },
    notes: 'Already removed comment should still store a verdict.',
  }),
  edge('edge_020', 'crosspost-short-selftext', {
    title: 'Crosspost',
    body: 'Original post elsewhere.',
    expected: { shouldStoreVerdict: true, shouldCallStage2: false, stage: 'SKIPPED_TOO_SHORT' },
    notes: 'Short crosspost selftext should length-gate and avoid Stage 2.',
  }),
];

if (records.length !== 20) {
  throw new Error(`Expected 20 edge cases, got ${records.length}`);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, records.map((record) => JSON.stringify(record)).join('\n') + '\n');
console.log(`Wrote ${records.length} records to ${OUT}`);

function edge(
  id: string,
  caseName: string,
  input: Partial<EdgeCaseRecord> & Pick<EdgeCaseRecord, 'body' | 'expected' | 'notes'>,
): EdgeCaseRecord {
  return {
    id,
    case: caseName,
    subreddit: input.subreddit ?? 'LighthouseLab',
    kind: input.kind ?? 'post',
    title: input.title ?? 'Edge case review',
    body: input.body,
    authorId: input.authorId ?? `t2_${id}`,
    authorName:
      input.authorStatus === 'deleted'
        ? undefined
        : (input.authorName ?? `edge_user_${id.slice(-3)}`),
    locked: input.locked,
    removed: input.removed,
    authorStatus: input.authorStatus ?? 'active',
    editCount: input.editCount ?? 0,
    expected: input.expected,
    notes: input.notes,
  };
}

function repeatToLength(input: string, length: number): string {
  let value = '';
  while (value.length < length) {
    value += input;
  }

  return value.slice(0, length);
}
