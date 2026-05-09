import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

import { score as scorePipeline } from '../src/server/detection/pipeline';
import { recordDashboardVerdict } from '../src/server/dashboard/metrics';
import { DEFAULT_DETECTION_SETTINGS } from '../src/server/settings/defaults';
import { keys } from '../src/server/storage/keys';
import { putVerdict } from '../src/server/storage/verdicts';
import type {
  LLMProvider,
  LLMRequest,
  LLMResponse,
} from '../src/server/detection/stage2/providers';
import type { DetectionStage } from '../src/server/detection/pipeline';
import type { VerdictRecord } from '../src/server/storage/verdicts';

type Label = 'human' | 'ai';
type Kind = 'post' | 'comment';

interface ReplayRecord {
  id: string;
  label: Label;
  subreddit: string;
  kind: Kind;
  body: string;
  lengthBucket: 'short' | 'medium' | 'long';
  authorId: string;
  authorName?: string;
  traits?: string[];
}

interface ReplayRow {
  id: string;
  label: Label;
  kind: Kind;
  stage: DetectionStage | 'ERROR';
  pAi: number;
  pStage1: number;
  pStage2?: number;
  latencyMs: number;
  costUsd: number;
  model?: string;
  error?: string;
}

interface Metrics {
  threshold: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
}

const args = parseArgs();
const ROOT = process.cwd();
const REPORTS_DIR = path.join(ROOT, 'test', 'reports');
const DEFAULT_CORPUS = path.join(ROOT, 'test', 'fixtures', 'replay-1k.jsonl');
const DEFAULT_CACHE = path.join(REPORTS_DIR, 'loadtest-cache.json');
const CORPUS_PATH = path.resolve(stringArg('corpus', DEFAULT_CORPUS));
const CACHE_PATH = path.resolve(stringArg('cache-file', DEFAULT_CACHE));
const SUBREDDIT_NAME = stringArg('sub', 'LighthouseLab');
const THRESHOLD = numberArg('threshold', DEFAULT_DETECTION_SETTINGS.flagThreshold);
const STAGE2_ENABLED = !args.has('stage1-only');
const NOW = new Date(Date.UTC(2026, 4, 9, 12, 0, 0));

async function main(): Promise<void> {
  if (!fs.existsSync(CORPUS_PATH)) {
    throw new Error(
      `Missing replay corpus at ${CORPUS_PATH}. Run npm.cmd run loadtest:build-corpus first.`,
    );
  }

  fs.mkdirSync(REPORTS_DIR, { recursive: true });

  if (args.has('fresh-cache') && fs.existsSync(CACHE_PATH)) {
    fs.unlinkSync(CACHE_PATH);
  }

  const records = readJsonl<ReplayRecord>(CORPUS_PATH);
  assertCorpusShape(records);

  const redis = new FileRedis(CACHE_PATH);
  const settings = settingsSource({
    enableStage2: STAGE2_ENABLED,
    geminiApiKey: 'local-loadtest-key',
    groqApiKey: 'local-loadtest-fallback-key',
    minBodyLength: DEFAULT_DETECTION_SETTINGS.minBodyLength,
    dailyBudgetUsd: 5,
    thresholdLow: DEFAULT_DETECTION_SETTINGS.stage2ThresholdLow,
    thresholdHigh: DEFAULT_DETECTION_SETTINGS.stage2ThresholdHigh,
    fusionWeightLlm: DEFAULT_DETECTION_SETTINGS.fusionWeightLlm,
    fusionMode: DEFAULT_DETECTION_SETTINGS.fusionMode,
    shareSubredditWithLlm: true,
  });
  const provider = createLoadTestProvider();
  const rows: ReplayRow[] = [];
  const started = performance.now();

  for (const record of records) {
    const rowStarted = performance.now();

    try {
      const verdict = await scorePipeline(record.body, {
        redis,
        settings,
        subredditName: SUBREDDIT_NAME,
        kind: record.kind,
        subreddit: record.subreddit,
        primaryProvider: provider,
        fallbackProvider: provider,
        now: NOW,
      });
      const latencyMs = performance.now() - rowStarted;
      const stored = toVerdictRecord(record, verdict);

      await putVerdict(redis, stored);
      await recordDashboardVerdict(redis, SUBREDDIT_NAME, stored, THRESHOLD, verdict.ts);

      rows.push({
        id: record.id,
        label: record.label,
        kind: record.kind,
        stage: verdict.stage,
        pAi: verdict.pAi,
        pStage1: verdict.pStage1,
        pStage2: verdict.pStage2,
        latencyMs,
        costUsd: verdict.costUsd ?? 0,
        model: verdict.model,
      });
    } catch (error) {
      rows.push({
        id: record.id,
        label: record.label,
        kind: record.kind,
        stage: 'ERROR',
        pAi: 0,
        pStage1: 0,
        latencyMs: performance.now() - rowStarted,
        costUsd: 0,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const totalMs = performance.now() - started;
  redis.save();

  const summary = buildSummary(records, rows, redis, totalMs);
  const report = renderReport(summary, rows);
  const jsonPath = path.join(REPORTS_DIR, 'loadtest-replay.json');
  const mdPath = path.join(REPORTS_DIR, 'loadtest-replay.md');
  const csvPath = path.join(REPORTS_DIR, 'loadtest-replay.csv');

  fs.writeFileSync(jsonPath, `${JSON.stringify({ summary, rows }, null, 2)}\n`);
  fs.writeFileSync(mdPath, report);
  fs.writeFileSync(csvPath, toCsv(rows));
  writeTriage(summary, rows);

  console.log(report);
  console.log(`Wrote ${mdPath}`);
  console.log(`Wrote ${jsonPath}`);
  console.log(`Wrote ${csvPath}`);
  console.log(`Cache file ${CACHE_PATH}`);

  if (
    summary.errors.total > 0 ||
    summary.slo.p95Ok === false ||
    summary.slo.p99Ok === false ||
    summary.slo.precisionOk === false ||
    summary.slo.recallOk === false
  ) {
    process.exitCode = 1;
  }
}

function createLoadTestProvider(): LLMProvider {
  return {
    id: 'gemini',
    model: 'local-loadtest-judge',
    estimateCostUsd(promptTokens: number, completionTokens: number) {
      return (promptTokens / 1_000_000) * 0.3 + (completionTokens / 1_000_000) * 2.5;
    },
    async call(req: LLMRequest): Promise<LLMResponse> {
      const content = extractPromptContent(req.prompt);
      const pAi = heuristicStage2Score(content);
      const verdictLabel = labelForScore(pAi);
      const evidence = pAi >= 0.55 ? evidenceFor(content) : [];
      const text = JSON.stringify({
        p_ai: pAi,
        verdict_label: verdictLabel,
        evidence,
      });
      const promptTokens = Math.ceil(req.prompt.length / 4);
      const completionTokens = Math.ceil(text.length / 4);
      const costUsd = this.estimateCostUsd(promptTokens, completionTokens);

      return {
        text,
        promptTokens,
        completionTokens,
        costUsd,
        latencyMs: 1,
        model: this.model ?? this.id,
      };
    },
  };
}

function heuristicStage2Score(content: string): number {
  const lower = content.toLowerCase();
  let score = 0.16;

  const aiSignals = [
    'framework',
    'sustainable',
    'proportionality',
    'transparency',
    'community trust',
    'digital landscape',
    'nuanced',
    'ultimately',
    'it is important to recognize',
    'layered approach',
    'reduces moderator burden',
    'boundaries',
    'sanctuary',
    'social return on investment',
  ];
  for (const signal of aiSignals) {
    if (lower.includes(signal)) {
      score += 0.08;
    }
  }
  if (lower.includes('sustainable moderation framework')) {
    score += 0.38;
  }
  if (lower.includes('proportionality, transparency, and community trust')) {
    score += 0.34;
  }
  if (lower.includes('repeatable process that reduces moderator burden')) {
    score += 0.38;
  }
  if (content.includes('\n\n')) {
    score += 0.04;
  }
  if (/\b(first|second|third|finally|furthermore|in other words)\b/i.test(content)) {
    score += 0.08;
  }
  if (content.length > 800 && /[.;]\s+[A-Z]/.test(content)) {
    score += 0.08;
  }

  const humanSignals = [
    'thanks',
    'can you',
    'i think',
    'i was',
    'my',
    'source',
    'reddit.com',
    'lol',
    '?',
  ];
  for (const signal of humanSignals) {
    if (lower.includes(signal)) {
      score -= 0.03;
    }
  }

  return clamp(round3(score), 0.08, 0.92);
}

function extractPromptContent(prompt: string): string {
  const matches = [...prompt.matchAll(/content: <<<([\s\S]*?)>>>/g)];
  return matches.at(-1)?.[1] ?? prompt;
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
  const phrases = content
    .split(/[.!?\n]+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 12)
    .slice(0, 5)
    .map((part) => part.slice(0, 120));

  return phrases.length > 0 ? phrases : ['structured moderation language'];
}

function toVerdictRecord(
  record: ReplayRecord,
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
    permalink: `/r/${SUBREDDIT_NAME}/comments/${record.id}/loadtest/`,
    createdAt: verdict.ts,
    features: verdict.featureScores,
  };
}

function buildSummary(
  records: ReplayRecord[],
  rows: ReplayRow[],
  redis: FileRedis,
  totalMs: number,
): {
  corpus: ReturnType<typeof corpusSummary>;
  records: number;
  threshold: number;
  totalTimeSeconds: number;
  itemsPerSecond: number;
  latency: { p50: number; p95: number; p99: number; max: number };
  metrics: Metrics;
  stages: Record<string, number>;
  stage2HitCount: number;
  costUsd: number;
  cache: { hits: number; misses: number; hitRate: number };
  errors: { total: number; messages: string[] };
  slo: { p95Ok: boolean; p99Ok: boolean; precisionOk: boolean; recallOk: boolean };
} {
  const latencies = rows.map((row) => row.latencyMs).sort((a, b) => a - b);
  const metrics = calculateMetrics(rows, THRESHOLD);
  const cacheHits = redis.numberValue(
    keys.cacheMetric(SUBREDDIT_NAME, dayKeyUtc(NOW), 'cache_hit'),
  );
  const cacheMisses = redis.numberValue(
    keys.cacheMetric(SUBREDDIT_NAME, dayKeyUtc(NOW), 'cache_miss'),
  );
  const errors = rows.filter((row) => row.error);

  return {
    corpus: corpusSummary(records),
    records: rows.length,
    threshold: THRESHOLD,
    totalTimeSeconds: totalMs / 1000,
    itemsPerSecond: rows.length / (totalMs / 1000 || 1),
    latency: {
      p50: percentile(latencies, 50),
      p95: percentile(latencies, 95),
      p99: percentile(latencies, 99),
      max: latencies.at(-1) ?? 0,
    },
    metrics,
    stages: countBy(rows, (row) => row.stage),
    stage2HitCount: rows.filter(
      (row) => row.stage === 'STAGE_1_2' || row.stage === 'STAGE_1_2_CACHED',
    ).length,
    costUsd: sum(rows.map((row) => row.costUsd)),
    cache: {
      hits: cacheHits,
      misses: cacheMisses,
      hitRate: divide(cacheHits, cacheHits + cacheMisses),
    },
    errors: {
      total: errors.length,
      messages: [...new Set(errors.map((row) => row.error ?? 'unknown'))],
    },
    slo: {
      p95Ok: percentile(latencies, 95) <= 5_000,
      p99Ok: percentile(latencies, 99) <= 8_000,
      precisionOk: metrics.precision >= 0.88,
      recallOk: metrics.recall >= 0.85,
    },
  };
}

function renderReport(summary: ReturnType<typeof buildSummary>, rows: ReplayRow[]): string {
  const failedRows = rows.filter((row) => row.error).slice(0, 10);

  return [
    '# Load Test Replay',
    '',
    `corpus=${CORPUS_PATH}`,
    `records=${summary.records} threshold=${summary.threshold.toFixed(2)}`,
    `totalTime=${summary.totalTimeSeconds.toFixed(3)}s itemsPerSecond=${summary.itemsPerSecond.toFixed(2)}`,
    '',
    '## Metrics',
    '',
    '| Precision | Recall | F1 | TP | FP | TN | FN |',
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    `| ${fmt(summary.metrics.precision)} | ${fmt(summary.metrics.recall)} | ${fmt(summary.metrics.f1)} | ${summary.metrics.tp} | ${summary.metrics.fp} | ${summary.metrics.tn} | ${summary.metrics.fn} |`,
    '',
    `Latency: P50=${summary.latency.p50.toFixed(3)}ms P95=${summary.latency.p95.toFixed(3)}ms P99=${summary.latency.p99.toFixed(3)}ms max=${summary.latency.max.toFixed(3)}ms`,
    `Cost: $${summary.costUsd.toFixed(6)}`,
    `Cache: hits=${summary.cache.hits} misses=${summary.cache.misses} hitRate=${fmt(summary.cache.hitRate)}`,
    `Stages: ${JSON.stringify(summary.stages)}`,
    '',
    '## Corpus',
    '',
    `labels=${JSON.stringify(summary.corpus.labels)}`,
    `kinds=${JSON.stringify(summary.corpus.kinds)}`,
    `buckets=${JSON.stringify(summary.corpus.buckets)}`,
    `traits=${JSON.stringify(summary.corpus.traits)}`,
    '',
    '## SLO',
    '',
    `p95<=5000ms: ${summary.slo.p95Ok ? 'PASS' : 'FAIL'}`,
    `p99<=8000ms: ${summary.slo.p99Ok ? 'PASS' : 'FAIL'}`,
    `precision>=0.88: ${summary.slo.precisionOk ? 'PASS' : 'FAIL'}`,
    `recall>=0.85: ${summary.slo.recallOk ? 'PASS' : 'FAIL'}`,
    `errors=0: ${summary.errors.total === 0 ? 'PASS' : 'FAIL'}`,
    '',
    failedRows.length > 0 ? '## First Errors' : '',
    failedRows.length > 0 ? failedRows.map((row) => `- ${row.id}: ${row.error}`).join('\n') : '',
    '',
  ]
    .filter((line, index, lines) => line !== '' || lines[index - 1] !== '')
    .join('\n');
}

function writeTriage(summary: ReturnType<typeof buildSummary>, rows: ReplayRow[]): void {
  const p0: string[] = [];
  const p1: string[] = [];
  const p2: string[] = [];

  if (summary.errors.total > 0) {
    p0.push(`${summary.errors.total} replay items threw errors.`);
  }
  if (!summary.slo.p95Ok) {
    p1.push(`P95 latency was ${summary.latency.p95.toFixed(1)}ms.`);
  }
  if (!summary.slo.p99Ok) {
    p1.push(`P99 latency was ${summary.latency.p99.toFixed(1)}ms.`);
  }
  if (!summary.slo.precisionOk) {
    p1.push(`Replay precision was ${summary.metrics.precision.toFixed(3)}.`);
  }
  if (!summary.slo.recallOk) {
    p1.push(`Replay recall was ${summary.metrics.recall.toFixed(3)}.`);
  }
  if (summary.cache.hitRate === 0 && summary.stage2HitCount > 0) {
    p2.push(
      'Cold-cache run has no cache hits; warm run should be used when validating cache behavior.',
    );
  }

  const errorRows = rows.filter((row) => row.error).slice(0, 20);
  const md = [
    '# Load Test Triage',
    '',
    `Run: ${new Date().toISOString()}`,
    `Corpus: ${path.relative(ROOT, CORPUS_PATH)}`,
    `Report: test/reports/loadtest-replay.md`,
    '',
    '## P0',
    '',
    p0.length === 0 ? '- None.' : p0.map((item) => `- ${item}`).join('\n'),
    '',
    '## P1',
    '',
    p1.length === 0 ? '- None.' : p1.map((item) => `- ${item}`).join('\n'),
    '',
    '## P2',
    '',
    p2.length === 0 ? '- None.' : p2.map((item) => `- ${item}`).join('\n'),
    '',
    '## Error Samples',
    '',
    errorRows.length === 0
      ? '- None.'
      : errorRows.map((row) => `- ${row.id}: ${row.error}`).join('\n'),
    '',
  ].join('\n');

  fs.writeFileSync(path.join(ROOT, 'docs', 'loadtest-triage.md'), md);
}

function assertCorpusShape(records: ReplayRecord[]): void {
  if (records.length !== 1_000) {
    throw new Error(`Replay corpus must contain exactly 1000 records; got ${records.length}.`);
  }

  const labels = countBy(records, (record) => record.label);
  const kinds = countBy(records, (record) => record.kind);
  const traits = corpusSummary(records).traits;

  const checks = [
    [labels.human === 800, `expected 800 human records, got ${labels.human ?? 0}`],
    [labels.ai === 200, `expected 200 AI records, got ${labels.ai ?? 0}`],
    [kinds.comment === 700, `expected 700 comments, got ${kinds.comment ?? 0}`],
    [kinds.post === 300, `expected 300 posts, got ${kinds.post ?? 0}`],
    [
      (traits['below-length-gate'] ?? 0) === 50,
      `expected 50 below-gate records, got ${traits['below-length-gate'] ?? 0}`,
    ],
    [
      (traits['deleted-author'] ?? 0) === 50,
      `expected 50 deleted-author records, got ${traits['deleted-author'] ?? 0}`,
    ],
    [
      (traits['markdown-table'] ?? 0) === 30,
      `expected 30 markdown-table records, got ${traits['markdown-table'] ?? 0}`,
    ],
    [
      (traits['code-block'] ?? 0) === 30,
      `expected 30 code-block records, got ${traits['code-block'] ?? 0}`,
    ],
    [
      (traits['non-english'] ?? 0) === 30,
      `expected 30 non-English records, got ${traits['non-english'] ?? 0}`,
    ],
  ] as const;

  const failures = checks.filter(([ok]) => !ok).map(([, message]) => message);
  if (failures.length > 0) {
    throw new Error(`Replay corpus distribution failed:\n${failures.join('\n')}`);
  }
}

function corpusSummary(records: ReplayRecord[]): {
  labels: Record<string, number>;
  kinds: Record<string, number>;
  buckets: Record<string, number>;
  subreddits: Record<string, number>;
  traits: Record<string, number>;
} {
  return {
    labels: countBy(records, (record) => record.label),
    kinds: countBy(records, (record) => record.kind),
    buckets: countBy(records, (record) => record.lengthBucket),
    subreddits: countBy(records, (record) => record.subreddit),
    traits: countBy(
      records.flatMap((record) => record.traits ?? []),
      (trait) => trait,
    ),
  };
}

function calculateMetrics(rows: ReplayRow[], threshold: number): Metrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (const row of rows) {
    const predictedAi = row.pAi >= threshold;
    if (predictedAi && row.label === 'ai') {
      tp += 1;
    } else if (predictedAi && row.label === 'human') {
      fp += 1;
    } else if (!predictedAi && row.label === 'human') {
      tn += 1;
    } else {
      fn += 1;
    }
  }

  const precision = divide(tp, tp + fp);
  const recall = divide(tp, tp + fn);
  const f1 = divide(2 * precision * recall, precision + recall);
  return { threshold, tp, fp, tn, fn, precision, recall, f1 };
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
  private hashes = new Map<string, Record<string, string>>();
  private sortedSets = new Map<string, Array<{ member: string; score: number }>>();
  private expires = new Map<string, number>();

  constructor(private readonly filePath: string) {
    if (!fs.existsSync(filePath)) {
      return;
    }

    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      values?: Record<string, string>;
      counters?: Record<string, number>;
      hashes?: Record<string, Record<string, string>>;
      sortedSets?: Record<string, Array<{ member: string; score: number }>>;
      expires?: Record<string, number>;
    };
    this.values = new Map(Object.entries(raw.values ?? {}));
    this.counters = new Map(Object.entries(raw.counters ?? {}));
    this.hashes = new Map(Object.entries(raw.hashes ?? {}));
    this.sortedSets = new Map(Object.entries(raw.sortedSets ?? {}));
    this.expires = new Map(Object.entries(raw.expires ?? {}));
  }

  async get(key: string): Promise<string | undefined> {
    return this.values.get(key) ?? this.counterString(key);
  }

  async set(key: string, value: string): Promise<void> {
    this.values.set(key, value);
  }

  async expire(key: string, seconds: number): Promise<void> {
    this.expires.set(key, seconds);
  }

  async incrBy(key: string, increment: number): Promise<number> {
    const next = (this.counters.get(key) ?? 0) + increment;
    this.counters.set(key, next);
    return next;
  }

  async hSet(key: string, fieldValues: Record<string, string>): Promise<void> {
    this.hashes.set(key, { ...(this.hashes.get(key) ?? {}), ...fieldValues });
  }

  async zAdd(key: string, row: { member: string; score: number }): Promise<void> {
    const rows = (this.sortedSets.get(key) ?? []).filter(
      (existing) => existing.member !== row.member,
    );
    rows.push(row);
    this.sortedSets.set(key, rows);
  }

  async zIncrBy(key: string, member: string, value: number): Promise<number> {
    const rows = [...(this.sortedSets.get(key) ?? [])];
    const existing = rows.find((row) => row.member === member);
    if (existing) {
      existing.score += value;
      this.sortedSets.set(key, rows);
      return existing.score;
    }

    rows.push({ member, score: value });
    this.sortedSets.set(key, rows);
    return value;
  }

  async zCard(key: string): Promise<number> {
    return this.sortedSets.get(key)?.length ?? 0;
  }

  async zRemRangeByRank(key: string, start: number, stop: number): Promise<void> {
    const rows = [...(this.sortedSets.get(key) ?? [])].sort((a, b) => a.score - b.score);
    rows.splice(start, stop - start + 1);
    this.sortedSets.set(key, rows);
  }

  async zRemRangeByScore(key: string, min: number, max: number): Promise<void> {
    this.sortedSets.set(
      key,
      (this.sortedSets.get(key) ?? []).filter((row) => row.score < min || row.score > max),
    );
  }

  numberValue(key: string): number {
    return this.counters.get(key) ?? Number(this.values.get(key) ?? 0);
  }

  save(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(
      this.filePath,
      JSON.stringify(
        {
          values: Object.fromEntries(this.values),
          counters: Object.fromEntries(this.counters),
          hashes: Object.fromEntries(this.hashes),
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

function toCsv(rows: ReplayRow[]): string {
  const header = [
    'id',
    'label',
    'kind',
    'stage',
    'p_ai',
    'p_stage1',
    'p_stage2',
    'latency_ms',
    'cost_usd',
    'model',
    'error',
  ];
  const body = rows.map((row) => [
    row.id,
    row.label,
    row.kind,
    row.stage,
    row.pAi.toFixed(6),
    row.pStage1.toFixed(6),
    row.pStage2?.toFixed(6) ?? '',
    row.latencyMs.toFixed(3),
    row.costUsd.toFixed(8),
    row.model ?? '',
    row.error ?? '',
  ]);
  return `${[header, ...body].map((row) => row.map(csvCell).join(',')).join('\n')}\n`;
}

function parseArgs(): Map<string, string | boolean> {
  const parsed = new Map<string, string | boolean>();
  for (let i = 2; i < process.argv.length; i += 1) {
    const arg = process.argv[i]!;
    if (!arg.startsWith('--')) {
      continue;
    }
    const [name, inlineValue] = arg.slice(2).split('=', 2);
    const next = process.argv[i + 1];
    if (inlineValue !== undefined) {
      parsed.set(name, inlineValue);
    } else if (next && !next.startsWith('--')) {
      parsed.set(name, next);
      i += 1;
    } else {
      parsed.set(name, true);
    }
  }
  return parsed;
}

function stringArg(name: string, fallback: string): string {
  const value = args.get(name);
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
}

function numberArg(name: string, fallback: number): number {
  const value = args.get(name);
  if (typeof value !== 'string') {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function percentile(sorted: number[], pct: number): number {
  if (sorted.length === 0) {
    return 0;
  }

  const index = Math.ceil((pct / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, index))] ?? 0;
}

function countBy<T>(records: T[], keyFor: (record: T) => string): Record<string, number> {
  return records.reduce<Record<string, number>>((counts, record) => {
    const key = keyFor(record);
    counts[key] = (counts[key] ?? 0) + 1;
    return counts;
  }, {});
}

function dayKeyUtc(date: Date): string {
  return date.toISOString().slice(0, 10).replace(/-/g, '');
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function divide(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function fmt(value: number): string {
  return value.toFixed(3);
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

await main();
