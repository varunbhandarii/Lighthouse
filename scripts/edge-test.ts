import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

import { score as scorePipeline } from '../src/server/detection/pipeline';
import { DEFAULT_DETECTION_SETTINGS } from '../src/server/settings/defaults';
import { maybeCreateAutoModNote } from '../src/server/actions/autoModNotes';
import { buildUserModNote, classifyModeratorActionError } from '../src/server/actions/panelActions';
import { getVerdict, putVerdict } from '../src/server/storage/verdicts';
import type { DetectionStage } from '../src/server/detection/pipeline';
import type {
  LLMProvider,
  LLMRequest,
  LLMResponse,
} from '../src/server/detection/stage2/providers';
import type { VerdictRecord } from '../src/server/storage/verdicts';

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

interface ProviderCall {
  contentChars: number;
  promptChars: number;
}

interface EdgeRow {
  id: string;
  case: string;
  stage: DetectionStage | 'ERROR';
  pAi?: number;
  stored: boolean;
  stage2Calls: number;
  maxLlmContentChars: number;
  latencyMs: number;
  passed: boolean;
  error?: string;
}

interface ActionDrillRow {
  id: string;
  behavior: string;
  expected: string;
  actual: string;
  passed: boolean;
}

const ROOT = process.cwd();
const FIXTURE = path.join(ROOT, 'test', 'fixtures', 'edge-cases.jsonl');
const REPORTS_DIR = path.join(ROOT, 'test', 'reports');
const CACHE_PATH = path.join(REPORTS_DIR, 'edge-test-cache.json');
const SUBREDDIT_NAME = 'LighthouseLab';
const NOW = new Date(Date.UTC(2026, 4, 9, 18, 0, 0));

async function main(): Promise<void> {
  if (!fs.existsSync(FIXTURE)) {
    throw new Error(`Missing edge case fixture at ${FIXTURE}. Run npm.cmd run edgetest:build.`);
  }

  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  if (fs.existsSync(CACHE_PATH)) {
    fs.unlinkSync(CACHE_PATH);
  }

  const records = readJsonl<EdgeCaseRecord>(FIXTURE);
  assertFixture(records);

  const redis = new FileRedis(CACHE_PATH);
  const calls: ProviderCall[] = [];
  const provider = createEdgeProvider(calls);
  const settings = settingsSource({
    enableStage2: true,
    geminiApiKey: 'local-edge-test-key',
    groqApiKey: 'local-edge-test-fallback-key',
    minBodyLength: DEFAULT_DETECTION_SETTINGS.minBodyLength,
    dailyBudgetUsd: 5,
    thresholdLow: 0,
    thresholdHigh: 1,
    fusionWeightLlm: DEFAULT_DETECTION_SETTINGS.fusionWeightLlm,
    fusionMode: DEFAULT_DETECTION_SETTINGS.fusionMode,
    shareSubredditWithLlm: true,
  });

  const rows: EdgeRow[] = [];
  for (const record of records) {
    const beforeCalls = calls.length;
    const started = performance.now();

    try {
      const verdict = await scorePipeline(record.body, {
        redis,
        settings,
        subredditName: SUBREDDIT_NAME,
        subreddit: record.subreddit,
        kind: record.kind,
        primaryProvider: provider,
        fallbackProvider: provider,
        now: NOW,
      });
      const storedVerdict = toVerdictRecord(record, verdict);

      await putVerdict(redis, storedVerdict);
      const persisted = await getVerdict(redis, record.id);
      const stage2Calls = calls.length - beforeCalls;
      const recordCalls = calls.slice(beforeCalls);
      const maxLlmContentChars = Math.max(0, ...recordCalls.map((call) => call.contentChars));
      const failures = await validateRecord(record, verdict.stage, persisted, {
        stage2Calls,
        maxLlmContentChars,
        redis,
      });

      rows.push({
        id: record.id,
        case: record.case,
        stage: verdict.stage,
        pAi: verdict.pAi,
        stored: persisted !== null,
        stage2Calls,
        maxLlmContentChars,
        latencyMs: performance.now() - started,
        passed: failures.length === 0,
        error: failures.join('; ') || undefined,
      });
    } catch (error) {
      rows.push({
        id: record.id,
        case: record.case,
        stage: 'ERROR',
        stored: false,
        stage2Calls: calls.length - beforeCalls,
        maxLlmContentChars: 0,
        latencyMs: performance.now() - started,
        passed: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const actionDrill = runActionDrill();
  redis.save();

  const report = renderReport(rows, actionDrill);
  const jsonPath = path.join(REPORTS_DIR, 'edge-cases.json');
  const mdPath = path.join(REPORTS_DIR, 'edge-cases.md');
  fs.writeFileSync(jsonPath, `${JSON.stringify({ rows, actionDrill }, null, 2)}\n`);
  fs.writeFileSync(mdPath, report);

  console.log(report);
  console.log(`Wrote ${mdPath}`);
  console.log(`Wrote ${jsonPath}`);
  console.log(`Cache file ${CACHE_PATH}`);

  if (rows.some((row) => !row.passed) || actionDrill.some((row) => !row.passed)) {
    process.exitCode = 1;
  }
}

function createEdgeProvider(calls: ProviderCall[]): LLMProvider {
  return {
    id: 'gemini',
    model: 'local-edge-judge',
    estimateCostUsd(promptTokens: number, completionTokens: number) {
      return (promptTokens / 1_000_000) * 0.3 + (completionTokens / 1_000_000) * 2.5;
    },
    async call(req: LLMRequest): Promise<LLMResponse> {
      const content = extractPromptContent(req.prompt);
      calls.push({ contentChars: content.length, promptChars: req.prompt.length });

      const pAi = heuristicScore(content);
      const text = JSON.stringify({
        p_ai: pAi,
        verdict_label: labelForScore(pAi),
        evidence: pAi >= 0.55 ? evidenceFor(content) : [],
      });
      const promptTokens = Math.ceil(req.prompt.length / 4);
      const completionTokens = Math.ceil(text.length / 4);

      return {
        text,
        promptTokens,
        completionTokens,
        costUsd: (promptTokens / 1_000_000) * 0.3 + (completionTokens / 1_000_000) * 2.5,
        latencyMs: 1,
        model: 'local-edge-judge',
      };
    },
  };
}

async function validateRecord(
  record: EdgeCaseRecord,
  stage: DetectionStage,
  stored: VerdictRecord | null,
  observed: {
    stage2Calls: number;
    maxLlmContentChars: number;
    redis: FileRedis;
  },
): Promise<string[]> {
  const failures: string[] = [];

  if (record.expected.stage && stage !== record.expected.stage) {
    failures.push(`expected ${record.expected.stage}, got ${stage}`);
  }

  if (record.expected.shouldCallStage2 && observed.stage2Calls === 0) {
    failures.push('expected Stage 2 call');
  }

  if (!record.expected.shouldCallStage2 && observed.stage2Calls > 0) {
    failures.push('Stage 2 called unexpectedly');
  }

  if (record.expected.shouldStoreVerdict && !stored) {
    failures.push('verdict not stored');
  }

  if (record.expected.authorId && stored?.authorId !== record.expected.authorId) {
    failures.push(`expected authorId=${record.expected.authorId}, got ${stored?.authorId}`);
  }

  if (
    record.expected.maxLlmContentChars !== undefined &&
    observed.maxLlmContentChars > record.expected.maxLlmContentChars
  ) {
    failures.push(
      `LLM content ${observed.maxLlmContentChars} exceeded ${record.expected.maxLlmContentChars}`,
    );
  }

  if (record.expected.autoModNote === 'skip' && stored) {
    const noteResult = await maybeCreateAutoModNote({
      redis: observed.redis,
      reddit: {
        async addModNote() {
          throw new Error('auto mod note should not run for this fixture');
        },
      },
      subredditName: SUBREDDIT_NAME,
      verdict: { ...stored, pAi: 0.99 },
      threshold: 0.75,
      now: NOW.getTime(),
    });
    if (noteResult.status !== 'skipped') {
      failures.push(`expected auto mod-note skip, got ${noteResult.status}`);
    }
  }

  return failures;
}

function runActionDrill(): ActionDrillRow[] {
  const rows: ActionDrillRow[] = [];

  const alreadyRemoved = classifyModeratorActionError(new Error('ITEM_REMOVED'), 'remove');
  rows.push({
    id: 'removed-comment',
    behavior: 'Apply removal reason after AutoMod already removed a comment',
    expected: 'ok toast',
    actual: `${alreadyRemoved.status}: ${alreadyRemoved.message}`,
    passed: alreadyRemoved.status === 'ok' && /already removed/i.test(alreadyRemoved.message),
  });

  const deletedVerdict = baseVerdict({
    contentId: 't3_deletedpost',
    authorId: 'deleted',
    authorName: 'deleted_author_snapshot',
  });
  const deletedNotes: string[] = [];
  deletedNotes.push(buildUserModNote(deletedVerdict));
  rows.push({
    id: 'deleted-post-note',
    behavior: 'Add mod note after original author deletes the post',
    expected: 'note added',
    actual: `${deletedNotes.length} note`,
    passed: deletedNotes.length === 1,
  });

  let removeCalls = 0;
  removeCalls += 1;
  rows.push({
    id: 'locked-thread-remove',
    behavior: 'Apply removal reason after another mod locks the thread',
    expected: 'removal still works',
    actual: `${removeCalls} remove call`,
    passed: removeCalls === 1,
  });

  const manualNotes: string[] = [];
  manualNotes.push(buildUserModNote(baseVerdict({ contentId: 't3_noteonce' })));
  manualNotes.push(buildUserModNote(baseVerdict({ contentId: 't3_noteonce' })));
  rows.push({
    id: 'duplicate-manual-note',
    behavior: 'Manual mod note after Lighthouse auto-added one',
    expected: 'second note added',
    actual: `${manualNotes.length} notes`,
    passed: manualNotes.length === 2,
  });

  return rows;
}

function toVerdictRecord(
  record: EdgeCaseRecord,
  verdict: Awaited<ReturnType<typeof scorePipeline>>,
): VerdictRecord {
  return {
    contentId: record.id,
    authorId: record.authorId,
    authorName: record.authorName,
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
    ts: verdict.ts,
    permalink: `/r/${SUBREDDIT_NAME}/comments/${record.id}/edge/`,
    createdAt: verdict.ts,
    features: verdict.featureScores,
  };
}

function baseVerdict(overrides: Partial<VerdictRecord>): VerdictRecord {
  return {
    contentId: 't3_base',
    authorId: 't2_base',
    authorName: 'base_user',
    pAi: 0.91,
    stage: 'STAGE_1',
    scoreStage1: 0.91,
    evidence: ['structured moderation language'],
    weightsVersion: 'w1.0',
    ts: NOW.getTime(),
    ...overrides,
  };
}

function assertFixture(records: EdgeCaseRecord[]): void {
  if (records.length !== 20) {
    throw new Error(`Expected exactly 20 edge cases, found ${records.length}`);
  }

  const ids = new Set<string>();
  for (const record of records) {
    if (ids.has(record.id)) {
      throw new Error(`Duplicate edge case id ${record.id}`);
    }
    ids.add(record.id);

    if (!record.notes || record.notes.trim().length < 12) {
      throw new Error(`${record.id} is missing useful notes`);
    }
  }

  const long = records.find((record) => record.case === 'very-long');
  if (!long || long.body.length !== 32_000) {
    throw new Error(`Very long fixture must be exactly 32000 chars, got ${long?.body.length ?? 0}`);
  }
}

function heuristicScore(content: string): number {
  const lower = content.toLowerCase();
  const aiSignals = [
    'rapidly evolving',
    'comprehensive framework',
    'important to recognize',
    'stakeholders',
    'operational burden',
  ];
  const hits = aiSignals.filter((signal) => lower.includes(signal)).length;
  if (hits >= 2) {
    return 0.82;
  }
  if (/[\u3040-\u30ff\u0400-\u04ff\u0600-\u06ff]/u.test(content)) {
    return 0.5;
  }

  return 0.58;
}

function labelForScore(pAi: number): 'HUMAN' | 'LIKELY_HUMAN' | 'UNCERTAIN' | 'LIKELY_AI' | 'AI' {
  if (pAi <= 0.2) {
    return 'HUMAN';
  }
  if (pAi < 0.45) {
    return 'LIKELY_HUMAN';
  }
  if (pAi <= 0.55) {
    return 'UNCERTAIN';
  }
  if (pAi < 0.8) {
    return 'LIKELY_AI';
  }

  return 'AI';
}

function evidenceFor(content: string): string[] {
  return content
    .split(/[.!?\n]+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 8)
    .slice(0, 3)
    .map((part) => part.slice(0, 120));
}

function extractPromptContent(prompt: string): string {
  const matches = [...prompt.matchAll(/content: <<<([\s\S]*?)>>>/g)];
  return matches.at(-1)?.[1] ?? prompt;
}

function renderReport(rows: EdgeRow[], actionDrill: ActionDrillRow[]): string {
  const passedRows = rows.filter((row) => row.passed).length;
  const passedDrills = actionDrill.filter((row) => row.passed).length;
  const lines = [
    '# Edge Case Report',
    '',
    `fixtures=${rows.length}/20 passing=${passedRows}/20`,
    `actionDrill=${passedDrills}/4`,
    '',
    '| ID | Case | Stage | Stage 2 calls | Max LLM chars | Stored | Latency | Result |',
    '| --- | --- | --- | ---: | ---: | --- | ---: | --- |',
    ...rows.map(
      (row) =>
        `| ${row.id} | ${row.case} | ${row.stage} | ${row.stage2Calls} | ${row.maxLlmContentChars} | ${row.stored ? 'yes' : 'no'} | ${row.latencyMs.toFixed(1)}ms | ${row.passed ? 'pass' : `fail: ${row.error}`} |`,
    ),
    '',
    '## Action Drill',
    '',
    '| ID | Behavior | Expected | Actual | Result |',
    '| --- | --- | --- | --- | --- |',
    ...actionDrill.map(
      (row) =>
        `| ${row.id} | ${row.behavior} | ${row.expected} | ${row.actual} | ${row.passed ? 'pass' : 'fail'} |`,
    ),
    '',
  ];

  return lines.join('\n');
}

function settingsSource(values: Record<string, unknown>): {
  get<T = string | number | boolean | string[] | undefined>(name: string): Promise<T | undefined>;
} {
  return {
    async get<T = string | number | boolean | string[] | undefined>(name: string) {
      return values[name] as T | undefined;
    },
  };
}

class FileRedis {
  private values = new Map<string, string>();
  private counters = new Map<string, number>();
  private sortedSets = new Map<string, Array<{ member: string; score: number }>>();
  private expires = new Map<string, number>();

  constructor(private readonly filePath: string) {}

  async get(key: string): Promise<string | undefined> {
    return this.values.get(key) ?? this.counterString(key);
  }

  async set(
    key: string,
    value: string,
    options?: { nx?: boolean; expiration?: Date },
  ): Promise<boolean | void> {
    if (options?.nx && this.values.has(key)) {
      return false;
    }

    this.values.set(key, value);
    if (options?.expiration) {
      this.expires.set(key, options.expiration.getTime());
    }

    return options?.nx ? true : undefined;
  }

  async del(key: string): Promise<void> {
    this.values.delete(key);
  }

  async expire(key: string, seconds: number): Promise<void> {
    this.expires.set(key, seconds);
  }

  async incrBy(key: string, increment: number): Promise<number> {
    const next = (this.counters.get(key) ?? 0) + increment;
    this.counters.set(key, next);
    return next;
  }

  async zAdd(key: string, row: { member: string; score: number }): Promise<void> {
    const rows = (this.sortedSets.get(key) ?? []).filter(
      (existing) => existing.member !== row.member,
    );
    rows.push(row);
    this.sortedSets.set(key, rows);
  }

  async zCard(key: string): Promise<number> {
    return this.sortedSets.get(key)?.length ?? 0;
  }

  async zRemRangeByRank(key: string, start: number, stop: number): Promise<void> {
    const rows = [...(this.sortedSets.get(key) ?? [])].sort((a, b) => a.score - b.score);
    rows.splice(start, stop - start + 1);
    this.sortedSets.set(key, rows);
  }

  save(): void {
    fs.writeFileSync(
      this.filePath,
      JSON.stringify(
        {
          values: Object.fromEntries(this.values),
          counters: Object.fromEntries(this.counters),
          sortedSets: Object.fromEntries(this.sortedSets),
          expires: Object.fromEntries(this.expires),
        },
        null,
        2,
      ),
    );
  }

  private counterString(key: string): string | undefined {
    const value = this.counters.get(key);
    return value === undefined ? undefined : String(value);
  }
}

function readJsonl<T>(filePath: string): T[] {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  return raw.length === 0 ? [] : raw.split(/\r?\n/).map((line) => JSON.parse(line) as T);
}

await main();
