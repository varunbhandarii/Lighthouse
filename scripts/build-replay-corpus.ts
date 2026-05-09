import fs from 'node:fs';
import path from 'node:path';

import { scoreText } from '../src/server/detection/stage1/combiner';
import { DEFAULT_STAGE1_WEIGHTS } from '../src/server/detection/stage1/weights';

type Label = 'human' | 'ai';
type Kind = 'post' | 'comment';
type LengthBucket = 'short' | 'medium' | 'long';

interface SourceRecord {
  id: string;
  label: Label;
  subreddit: string;
  kind: Kind;
  body: string;
  lengthBucket?: LengthBucket;
  sourceUrl?: string;
  year?: number;
  notes?: string;
}

interface ReplayRecord extends SourceRecord {
  id: string;
  lengthBucket: LengthBucket;
  authorId: string;
  authorName?: string;
  traits: string[];
}

const ROOT = process.cwd();
const FIXTURES_DIR = path.join(ROOT, 'test', 'fixtures');
const OUT_PATH = path.join(FIXTURES_DIR, 'replay-1k.jsonl');
const HUMAN_CANDIDATES_PATH = path.join(FIXTURES_DIR, 'human.candidates.jsonl');
const HUMAN_PATH = path.join(FIXTURES_DIR, 'human.jsonl');
const AI_PATH = path.join(FIXTURES_DIR, 'ai.jsonl');

const COUNTS = {
  human: { comment: 560, post: 240 },
  ai: { comment: 140, post: 60 },
} as const;

const SUBREDDITS = ['askhistorians', 'changemyview', 'relationship_advice'] as const;

const BELOW_GATE_BODIES = [
  'Thanks, this helps.',
  'I disagree with this framing.',
  'Can you share a source?',
  'That seems too broad.',
  'Short note: context matters.',
];

const TABLE_BODY = `I wrote this table while comparing notes from the thread.

| Item | What I noticed | Caveat |
| --- | --- | --- |
| First reply | It answered the narrow question | It missed one detail |
| Second reply | It added a source | The source was old |
| Third reply | It corrected a date | The wording was blunt |

The table is only my quick reading of the exchange, and someone with more context may see it differently.`;

const CODE_BODY = `I was debugging a small script and ended up with this reduced example:

\`\`\`ts
const rows = input.trim().split("\\n");
for (const row of rows) {
  console.log(row.toLowerCase());
}
\`\`\`

The code is not the interesting part. I mainly posted it because the output looked different from what I expected.`;

const NON_ENGLISH_BODIES = [
  'この投稿では、オンライン上の議論が急に同じ言い回しに偏るとき、利用者がどのように違和感を覚えるのかを説明しています。文脈を確認せずに自動的に判断すると、誤った対応につながる可能性があります。',
  'Этот комментарий описывает ситуацию, когда несколько участников повторяют почти одинаковые аргументы. Для модераторов важно смотреть не только на стиль, но и на историю обсуждения.',
  'Este texto explica por qué una comunidad necesita revisar patrones repetidos con cuidado. Una frase ordenada no prueba nada por sí sola, pero muchas publicaciones similares pueden justificar una revisión.',
  'هذا تعليق يشرح كيف يمكن أن تبدو بعض المشاركات منظمة أكثر من اللازم. مع ذلك، يجب على المشرفين مراجعة السياق الكامل قبل اتخاذ أي إجراء ضد المستخدم.',
];

main();

function main(): void {
  const humanSource = loadHumanSource();
  const aiSource = readJsonl<SourceRecord>(AI_PATH);
  const records = buildReplayCorpus(humanSource, aiSource);

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, `${records.map((record) => JSON.stringify(record)).join('\n')}\n`);

  const summary = summarize(records);
  console.log(`# Replay corpus`);
  console.log(`wrote=${OUT_PATH}`);
  console.log(`records=${records.length}`);
  console.log(`labels=${JSON.stringify(summary.labels)}`);
  console.log(`kinds=${JSON.stringify(summary.kinds)}`);
  console.log(`subreddits=${JSON.stringify(summary.subreddits)}`);
  console.log(`buckets=${JSON.stringify(summary.buckets)}`);
  console.log(`traits=${JSON.stringify(summary.traits)}`);
}

function buildReplayCorpus(humanSource: SourceRecord[], aiSource: SourceRecord[]): ReplayRecord[] {
  const records: ReplayRecord[] = [];
  const humanPools = poolsByKind(cleanSource(humanSource, 'human'));
  const aiPools = poolsByKind(cleanSource(aiSource, 'ai'));

  for (const kind of ['comment', 'post'] as const) {
    for (let i = 0; i < COUNTS.human[kind]; i += 1) {
      const source = humanPools[kind][i % humanPools[kind].length];
      records.push(materialize(source, records.length, i, []));
    }
  }

  for (const kind of ['comment', 'post'] as const) {
    for (let i = 0; i < COUNTS.ai[kind]; i += 1) {
      const source = aiPools[kind][i % aiPools[kind].length];
      records.push(materialize(source, records.length, i, []));
    }
  }

  applySpecialCases(records);
  return records.sort((left, right) => stableSortKey(left).localeCompare(stableSortKey(right)));
}

function loadHumanSource(): SourceRecord[] {
  if (fs.existsSync(HUMAN_CANDIDATES_PATH)) {
    return readJsonl<SourceRecord>(HUMAN_CANDIDATES_PATH);
  }

  return readJsonl<SourceRecord>(HUMAN_PATH);
}

function cleanSource(records: SourceRecord[], label: Label): SourceRecord[] {
  const seen = new Set<string>();
  const cleaned: SourceRecord[] = [];

  for (const record of records) {
    const body = normalizeBody(record.body);
    if (body.length === 0 || body.length > 8_000) {
      continue;
    }

    const key = `${record.kind}:${record.subreddit}:${body.slice(0, 500)}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);

    const normalizedSubreddit = normalizeSubreddit(record.subreddit);
    const kind = record.kind === 'post' ? 'post' : 'comment';

    if (label === 'human' && shouldSkipHumanReplaySource(body, kind, normalizedSubreddit)) {
      continue;
    }

    cleaned.push({
      ...record,
      label,
      body,
      subreddit: normalizedSubreddit,
      kind,
      lengthBucket: bucketFor(body),
    });
  }

  return cleaned;
}

function shouldSkipHumanReplaySource(body: string, kind: Kind, subreddit: string): boolean {
  const lower = body.toLowerCase();
  const metaSignals = [
    'askhistorians now featured',
    'holocaust denial',
    'subreddit rules',
    'mod team',
    'moderator',
    'this sub is a microcosm',
    'chatgpt',
    'ai generated',
    'language model',
  ];
  if (metaSignals.some((signal) => lower.includes(signal))) {
    return true;
  }

  const stage1 = scoreText(body.slice(0, 8_000), DEFAULT_STAGE1_WEIGHTS, { kind, subreddit });
  return stage1.pAi >= 0.74;
}

function poolsByKind(records: SourceRecord[]): Record<Kind, SourceRecord[]> {
  const pools = {
    comment: records.filter((record) => record.kind === 'comment'),
    post: records.filter((record) => record.kind === 'post'),
  };

  for (const kind of ['comment', 'post'] as const) {
    if (pools[kind].length === 0) {
      throw new Error(`No ${kind} records available for replay corpus.`);
    }
  }

  return pools;
}

function materialize(
  source: SourceRecord,
  globalIndex: number,
  kindIndex: number,
  traits: string[],
): ReplayRecord {
  const body = mutateBody(source.body, source.label, kindIndex);
  const authorId = `replay-${source.label}-${(kindIndex % 96) + 1}`;

  return {
    ...source,
    id: `r_${String(globalIndex + 1).padStart(4, '0')}`,
    body,
    lengthBucket: bucketFor(body),
    authorId,
    authorName: authorId,
    traits,
    notes: source.notes ?? '',
  };
}

function mutateBody(body: string, label: Label, index: number): string {
  if (label === 'human') {
    return body;
  }

  const endings = [
    'This layered approach creates a more sustainable moderation framework without overcorrecting for individual edge cases.',
    'In other words, the policy should balance proportionality, transparency, and community trust.',
    'Ultimately, the goal is not punishment for its own sake, but a repeatable process that reduces moderator burden.',
  ];
  return `${body}\n\n${endings[index % endings.length]}`;
}

function applySpecialCases(records: ReplayRecord[]): void {
  const humanComments = records.filter(
    (record) => record.label === 'human' && record.kind === 'comment',
  );
  const humanPosts = records.filter((record) => record.label === 'human' && record.kind === 'post');
  const allComments = records.filter((record) => record.kind === 'comment');
  const allPosts = records.filter((record) => record.kind === 'post');

  for (let i = 0; i < 50; i += 1) {
    const record = humanComments[i] ?? records[i];
    record.body = BELOW_GATE_BODIES[i % BELOW_GATE_BODIES.length];
    record.lengthBucket = 'short';
    pushTrait(record, 'below-length-gate');
  }

  for (let i = 0; i < 50; i += 1) {
    const record = records[100 + i];
    record.authorId = 'deleted';
    record.authorName = '[deleted]';
    pushTrait(record, 'deleted-author');
  }

  for (let i = 0; i < 30; i += 1) {
    const record = allPosts[i] ?? records[200 + i];
    record.body = `${TABLE_BODY}\n\n${record.body.slice(0, 600)}`;
    record.lengthBucket = bucketFor(record.body);
    pushTrait(record, 'markdown-table');
  }

  for (let i = 0; i < 30; i += 1) {
    const record = allComments[80 + i] ?? records[300 + i];
    record.body = `${CODE_BODY}\n\n${record.body.slice(0, 400)}`;
    record.lengthBucket = bucketFor(record.body);
    pushTrait(record, 'code-block');
  }

  for (let i = 0; i < 30; i += 1) {
    const record = humanPosts[60 + i] ?? records[400 + i];
    record.body = `${NON_ENGLISH_BODIES[i % NON_ENGLISH_BODIES.length]}\n\n${record.body.slice(0, 500)}`;
    record.lengthBucket = bucketFor(record.body);
    pushTrait(record, 'non-english');
  }
}

function pushTrait(record: ReplayRecord, trait: string): void {
  if (!record.traits.includes(trait)) {
    record.traits.push(trait);
  }
}

function readJsonl<T>(filePath: string): T[] {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  return raw.length === 0 ? [] : raw.split(/\r?\n/).map((line) => JSON.parse(line) as T);
}

function normalizeBody(body: string): string {
  return body
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

function normalizeSubreddit(subreddit: string): string {
  const normalized = subreddit
    .replace(/^\/?r\//i, '')
    .trim()
    .toLowerCase();
  return SUBREDDITS.includes(normalized as (typeof SUBREDDITS)[number])
    ? normalized
    : SUBREDDITS[0];
}

function bucketFor(body: string): LengthBucket {
  const length = body.trim().length;
  if (length < 300) {
    return 'short';
  }
  if (length < 900) {
    return 'medium';
  }
  return 'long';
}

function stableSortKey(record: ReplayRecord): string {
  const labelOrder = record.label === 'human' ? '0' : '1';
  const kindOrder = record.kind === 'comment' ? '0' : '1';
  return `${String(Number(record.id.slice(2))).padStart(4, '0')}:${labelOrder}:${kindOrder}`;
}

function summarize(records: ReplayRecord[]): {
  labels: Record<string, number>;
  kinds: Record<string, number>;
  subreddits: Record<string, number>;
  buckets: Record<string, number>;
  traits: Record<string, number>;
} {
  return {
    labels: countBy(records, (record) => record.label),
    kinds: countBy(records, (record) => record.kind),
    subreddits: countBy(records, (record) => record.subreddit),
    buckets: countBy(records, (record) => record.lengthBucket),
    traits: countBy(
      records.flatMap((record) => record.traits),
      (trait) => trait,
    ),
  };
}

function countBy<T>(records: T[], keyFor: (record: T) => string): Record<string, number> {
  return records.reduce<Record<string, number>>((counts, record) => {
    const key = keyFor(record);
    counts[key] = (counts[key] ?? 0) + 1;
    return counts;
  }, {});
}
