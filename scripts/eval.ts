import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

import { score as scorePipeline } from '../src/server/detection/pipeline';
import { scoreText } from '../src/server/detection/stage1/combiner';
import { STAGE1_FEATURES } from '../src/server/detection/stage1/features';
import type { FeatureOutput } from '../src/server/detection/stage1/features';
import { fuseProbabilities } from '../src/server/detection/stage2/fusion';
import { getBreakerState } from '../src/server/detection/stage2/breaker';
import weightsJson from '../src/server/detection/stage1/weights.json';
import { DEFAULT_DETECTION_SETTINGS } from '../src/server/settings/defaults';
import { keys } from '../src/server/storage/keys';
import type { FusionMode } from '../src/server/settings/defaults';
import type { Stage1Weights } from '../src/server/detection/stage1/combiner';
import type { DetectionStage } from '../src/server/detection/pipeline';
import type { RoutingReason } from '../src/server/detection/stage2/router';

interface BenchmarkRecord {
  id: string;
  label: 'human' | 'ai';
  subreddit: string;
  kind: 'post' | 'comment';
  body: string;
  lengthBucket: 'short' | 'medium' | 'long';
}

interface SplitManifest {
  test: string[];
}

interface Prediction {
  id: string;
  label: 'human' | 'ai';
  subreddit: string;
  kind: 'post' | 'comment';
  lengthBucket: string;
  pAi: number;
  pStage1: number;
  pStage2?: number;
  stage?: DetectionStage;
  routingReason?: RoutingReason;
  model?: string;
  costUsd?: number;
  latencyMs: number;
  text: string;
  features: Record<string, FeatureOutput>;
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
  falsePositiveRate: number;
  falseNegativeRate: number;
}

interface FusionSweepRow {
  weight: number;
  metrics: Metrics;
}

const DEFAULT_THRESHOLDS = [0.5, 0.7, 0.85] as const;
const FUSION_WEIGHTS = [0.5, 0.6, 0.7, 0.8] as const;
const runAblation = process.argv.includes('--ablate');
const runStage2 = process.argv.includes('--stage2');
const freshCache = process.argv.includes('--fresh-cache');
const TARGET_THRESHOLD = numberArg('--threshold', 0.7);
const THRESHOLDS = uniqueSortedThresholds([...DEFAULT_THRESHOLDS, TARGET_THRESHOLD]);
const SUBREDDIT_NAME = 'benchmark';
const reportsDir = path.join(process.cwd(), 'test', 'reports');
const stage1CsvPath = path.join(reportsDir, 'last-eval.csv');
const stage2CsvPath = path.join(reportsDir, reportBasename('csv'));
const stage2ReportPath = path.join(reportsDir, reportBasename('md'));
const stage2CachePath = argValue('--cache-file') ?? path.join(reportsDir, 'phase2-eval-cache.json');
const weights = weightsJson as Stage1Weights;

async function main(): Promise<void> {
  fs.mkdirSync(reportsDir, { recursive: true });

  if (runStage2) {
    await runStage2Eval();
    return;
  }

  runStage1Eval();
}

function runStage1Eval(): void {
  const predictions = evaluateRecords(loadTestRecords(), weights);
  const metrics = THRESHOLDS.map((threshold) => calculateMetrics(predictions, threshold));
  const targetMetrics = mustFindTargetMetrics(metrics);

  fs.writeFileSync(stage1CsvPath, toCsv(predictions));

  printReport(predictions, metrics, targetMetrics);
  printErrors(predictions, TARGET_THRESHOLD);

  if (runAblation) {
    printAblation(predictions, weights, TARGET_THRESHOLD);
  }

  if (targetMetrics.precision < 0.75 || targetMetrics.recall < 0.55) {
    process.exitCode = 1;
  }
}

async function runStage2Eval(): Promise<void> {
  const geminiApiKey = process.env.GEMINI_API_KEY;
  if (!geminiApiKey) {
    console.error('Missing GEMINI_API_KEY.');
    console.error('Example: $env:GEMINI_API_KEY = "..." ; npm.cmd run eval -- --stage2');
    process.exitCode = 1;
    return;
  }

  if (freshCache && fs.existsSync(stage2CachePath)) {
    fs.unlinkSync(stage2CachePath);
  }

  const redis = new FileRedis(stage2CachePath);
  const counterBaseline = evalCounterSnapshot(redis);
  const settings = settingsSource({
    enableStage2: true,
    geminiApiKey,
    groqApiKey: process.env.GROQ_API_KEY,
    minBodyLength: Number(process.env.LIGHTHOUSE_EVAL_MIN_BODY_LENGTH ?? 0),
    dailyBudgetUsd: Number(process.env.LIGHTHOUSE_EVAL_DAILY_BUDGET_USD ?? 5),
    stage2ThresholdLow: Number(
      process.env.LIGHTHOUSE_EVAL_STAGE2_LO ?? DEFAULT_DETECTION_SETTINGS.stage2ThresholdLow,
    ),
    stage2ThresholdHigh: Number(
      process.env.LIGHTHOUSE_EVAL_STAGE2_HI ?? DEFAULT_DETECTION_SETTINGS.stage2ThresholdHigh,
    ),
    fusionWeightLlm: DEFAULT_DETECTION_SETTINGS.fusionWeightLlm,
    fusionMode: DEFAULT_DETECTION_SETTINGS.fusionMode,
    shareSubredditWithLlm: true,
  });
  const predictions: Prediction[] = [];

  for (const record of loadTestRecords()) {
    const started = performance.now();
    const verdict = await scorePipeline(record.body, {
      redis,
      settings,
      subredditName: SUBREDDIT_NAME,
      kind: record.kind,
    });
    const latencyMs = performance.now() - started;

    predictions.push({
      id: record.id,
      label: record.label,
      subreddit: record.subreddit,
      kind: record.kind,
      lengthBucket: record.lengthBucket,
      pAi: verdict.pAi,
      pStage1: verdict.pStage1,
      pStage2: verdict.pStage2,
      stage: verdict.stage,
      routingReason: verdict.routingReason,
      model: verdict.model,
      costUsd: verdict.costUsd,
      latencyMs,
      text: record.body,
      features: verdict.features,
    });

    console.log(
      `${record.id} ${record.label} ${verdict.stage} p=${verdict.pAi.toFixed(3)} s1=${verdict.pStage1.toFixed(3)} s2=${verdict.pStage2?.toFixed(3) ?? 'n/a'} ${latencyMs.toFixed(0)}ms`,
    );
  }

  redis.save();

  const metrics = THRESHOLDS.map((threshold) => calculateMetrics(predictions, threshold));
  const targetMetrics = mustFindTargetMetrics(metrics);
  const sweepRows = sweepFusionWeights(predictions);
  const bestFusion = chooseBestFusionWeight(sweepRows);
  const summary = await stage2Summary(redis, predictions, counterBaseline);
  const report = renderStage2Report(
    predictions,
    metrics,
    targetMetrics,
    sweepRows,
    bestFusion,
    summary,
  );

  fs.writeFileSync(stage2CsvPath, toCsv(predictions));
  fs.writeFileSync(stage2ReportPath, report);

  console.log('');
  console.log(report);
  console.log(`Wrote ${stage2ReportPath}`);
  console.log(`Wrote ${stage2CsvPath}`);
  console.log(`Cache file ${stage2CachePath}`);

  if (targetMetrics.precision < 0.85 || targetMetrics.recall < 0.7) {
    process.exitCode = 1;
  }
}

function evaluateRecords(records: BenchmarkRecord[], weights: Stage1Weights): Prediction[] {
  return records.map((record) => {
    const started = performance.now();
    const verdict = scoreText(record.body, weights, {
      subreddit: record.subreddit,
      kind: record.kind,
    });
    const latencyMs = performance.now() - started;

    return {
      id: record.id,
      label: record.label,
      subreddit: record.subreddit,
      kind: record.kind,
      lengthBucket: record.lengthBucket,
      pAi: verdict.pAi,
      pStage1: verdict.pAi,
      latencyMs,
      text: record.body,
      features: verdict.features,
    };
  });
}

function printReport(predictions: Prediction[], rows: Metrics[], target: Metrics): void {
  console.log('# Stage 1 Evaluation');
  console.log('');
  console.log(`weights=${weights.version} trainedAt=${weights.trainedAt}`);
  console.log(`records=${predictions.length} report=${stage1CsvPath}`);
  console.log('');
  printMetricTable(rows);

  console.log('');
  console.log(`Confusion matrix at theta=${TARGET_THRESHOLD.toFixed(2)}`);
  console.log(`TP=${target.tp} FP=${target.fp}`);
  console.log(`FN=${target.fn} TN=${target.tn}`);

  const latencies = predictions.map((prediction) => prediction.latencyMs).sort((a, b) => a - b);
  console.log('');
  console.log(
    `Latency: P50=${percentile(latencies, 50).toFixed(3)}ms P95=${percentile(latencies, 95).toFixed(3)}ms P99=${percentile(latencies, 99).toFixed(3)}ms`,
  );
  console.log('');
}

function renderStage2Report(
  predictions: Prediction[],
  rows: Metrics[],
  target: Metrics,
  sweepRows: FusionSweepRow[],
  bestFusion: FusionSweepRow,
  summary: Awaited<ReturnType<typeof stage2Summary>>,
): string {
  const latencies = predictions.map((prediction) => prediction.latencyMs).sort((a, b) => a - b);
  const lines = [
    '# Combined Detection Evaluation',
    '',
    `weights=${weights.version}`,
    `records=${predictions.length}`,
    `threshold=${TARGET_THRESHOLD.toFixed(2)}`,
    `cacheFile=${stage2CachePath}`,
    '',
    '## Metrics',
    '',
    metricTable(rows),
    '',
    thresholdNotes(rows),
    '',
    `Confusion matrix at theta=${TARGET_THRESHOLD.toFixed(2)}: TP=${target.tp} FP=${target.fp} FN=${target.fn} TN=${target.tn}`,
    `Latency: P50=${percentile(latencies, 50).toFixed(1)}ms P95=${percentile(latencies, 95).toFixed(1)}ms P99=${percentile(latencies, 99).toFixed(1)}ms`,
    '',
    '## Stage 2',
    '',
    `stage2HitCount=${summary.stage2HitCount}`,
    `grayZoneRate=${formatMetric(summary.grayZoneRate)}`,
    `cacheHits=${summary.cacheHits}`,
    `cacheMisses=${summary.cacheMisses}`,
    `cacheHitRate=${formatMetric(summary.cacheHitRate)}`,
    `totalCostUsd=${summary.totalCostUsd.toFixed(6)}`,
    `providerFailureCount=${summary.providerFailureCount}`,
    `parseFailureCount=${summary.parseFailureCount}`,
    `geminiBreaker=${summary.geminiBreaker}`,
    `groqBreaker=${summary.groqBreaker}`,
    '',
    '## Fusion Sweep',
    '',
    '| w_llm | Precision | Recall | F1 | TP | FP | TN | FN |',
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...sweepRows.map(
      (row) =>
        `| ${row.weight.toFixed(1)} | ${formatMetric(row.metrics.precision)} | ${formatMetric(row.metrics.recall)} | ${formatMetric(row.metrics.f1)} | ${row.metrics.tp} | ${row.metrics.fp} | ${row.metrics.tn} | ${row.metrics.fn} |`,
    ),
    '',
    `Selected fusionWeightLlm=${bestFusion.weight.toFixed(1)} (current default=${DEFAULT_DETECTION_SETTINGS.fusionWeightLlm.toFixed(1)})`,
    '',
    '## Sample Rows',
    '',
    '| ID | Label | Stage | p_ai | p_stage1 | p_stage2 | Model | Cost |',
    '| --- | --- | --- | ---: | ---: | ---: | --- | ---: |',
    ...predictions
      .slice(0, 30)
      .map(
        (prediction) =>
          `| ${prediction.id} | ${prediction.label} | ${prediction.stage ?? 'STAGE_1'} | ${prediction.pAi.toFixed(3)} | ${prediction.pStage1.toFixed(3)} | ${prediction.pStage2?.toFixed(3) ?? ''} | ${prediction.model ?? ''} | ${(prediction.costUsd ?? 0).toFixed(6)} |`,
      ),
    '',
  ];

  return `${lines.join('\n')}\n`;
}

function thresholdNotes(rows: Metrics[]): string {
  const baseline = rows.find((row) => row.threshold === 0.7);
  const target = rows.find((row) => row.threshold === TARGET_THRESHOLD);
  if (!baseline || !target || TARGET_THRESHOLD === 0.7) {
    return 'Threshold note: target threshold is the 0.70 baseline.';
  }

  const lines = [
    'Threshold note:',
    `- Versus 0.70: precision ${signedMetric(target.precision - baseline.precision)}, recall ${signedMetric(target.recall - baseline.recall)}, F1 ${signedMetric(target.f1 - baseline.f1)}.`,
  ];

  if (TARGET_THRESHOLD === 0.75 && target.recall <= 0.8) {
    lines.push(
      '- Recall falls to 0.80 or below at 0.75; recall-sensitive communities should consider 0.65-0.70 until calibration has local feedback.',
    );
  }

  return lines.join('\n');
}

async function stage2Summary(
  redis: FileRedis,
  predictions: Prediction[],
  baseline: EvalCounterSnapshot,
): Promise<{
  stage2HitCount: number;
  grayZoneRate: number;
  cacheHits: number;
  cacheMisses: number;
  cacheHitRate: number;
  totalCostUsd: number;
  providerFailureCount: number;
  parseFailureCount: number;
  geminiBreaker: string;
  groqBreaker: string;
}> {
  const current = evalCounterSnapshot(redis);
  const cacheHits = current.cacheHits - baseline.cacheHits;
  const cacheMisses = current.cacheMisses - baseline.cacheMisses;
  const cacheReads = cacheHits + cacheMisses;
  const parseFailureCount = current.parseFailures - baseline.parseFailures;
  const providerFailureCount = current.providerFailures - baseline.providerFailures;
  const geminiBreaker = await getBreakerState(redis, 'gemini');
  const groqBreaker = await getBreakerState(redis, 'groq');

  return {
    stage2HitCount: predictions.filter(
      (prediction) => prediction.stage === 'STAGE_1_2' || prediction.stage === 'STAGE_1_2_CACHED',
    ).length,
    grayZoneRate: divide(
      predictions.filter((prediction) => prediction.routingReason === 'GRAY_ZONE').length,
      predictions.length,
    ),
    cacheHits,
    cacheMisses,
    cacheHitRate: cacheReads === 0 ? 0 : cacheHits / cacheReads,
    totalCostUsd: predictions.reduce((sum, prediction) => sum + (prediction.costUsd ?? 0), 0),
    providerFailureCount,
    parseFailureCount,
    geminiBreaker: `${geminiBreaker.state}/${geminiBreaker.failures}`,
    groqBreaker: `${groqBreaker.state}/${groqBreaker.failures}`,
  };
}

interface EvalCounterSnapshot {
  cacheHits: number;
  cacheMisses: number;
  parseFailures: number;
  providerFailures: number;
}

function evalCounterSnapshot(redis: FileRedis, date = new Date()): EvalCounterSnapshot {
  const day = todayUtc(date);
  return {
    cacheHits: redis.numberValue(keys.cacheMetric(SUBREDDIT_NAME, day, 'cache_hit')),
    cacheMisses: redis.numberValue(keys.cacheMetric(SUBREDDIT_NAME, day, 'cache_miss')),
    parseFailures: redis.numberValue(keys.stage2Metric(SUBREDDIT_NAME, day, 'parse_failure')),
    providerFailures: redis.numberValue(keys.stage2Metric(SUBREDDIT_NAME, day, 'provider_failure')),
  };
}

function printMetricTable(rows: Metrics[]): void {
  console.log(metricTable(rows));
}

function metricTable(rows: Metrics[]): string {
  return [
    '| Threshold | Precision | Recall | F1 | FPR | FNR | TP | FP | TN | FN |',
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...rows.map(
      (row) =>
        `| ${row.threshold.toFixed(2)} | ${formatMetric(row.precision)} | ${formatMetric(row.recall)} | ${formatMetric(row.f1)} | ${formatMetric(row.falsePositiveRate)} | ${formatMetric(row.falseNegativeRate)} | ${row.tp} | ${row.fp} | ${row.tn} | ${row.fn} |`,
    ),
  ].join('\n');
}

function printErrors(predictions: Prediction[], threshold: number): void {
  const falsePositives = predictions
    .filter((prediction) => prediction.label === 'human' && prediction.pAi >= threshold)
    .sort((a, b) => b.pAi - a.pAi)
    .slice(0, 10);
  const falseNegatives = predictions
    .filter((prediction) => prediction.label === 'ai' && prediction.pAi < threshold)
    .sort((a, b) => a.pAi - b.pAi)
    .slice(0, 10);

  console.log(`Top false positives at theta=${threshold.toFixed(2)}`);
  printErrorRows(falsePositives);
  console.log('');
  console.log(`Top false negatives at theta=${threshold.toFixed(2)}`);
  printErrorRows(falseNegatives);
  console.log('');
}

function printErrorRows(rows: Prediction[]): void {
  if (rows.length === 0) {
    console.log('(none)');
    return;
  }

  for (const row of rows) {
    console.log(
      `- ${row.id} pAi=${row.pAi.toFixed(3)} ${row.subreddit}/${row.kind}/${row.lengthBucket}`,
    );
    console.log(`  features: ${topFeatures(row).join(', ')}`);
    console.log(`  text: ${preview(row.text)}`);
  }
}

function printAblation(predictions: Prediction[], weights: Stage1Weights, threshold: number): void {
  const baseline = calculateMetrics(predictions, threshold);

  console.log(`Leave-one-feature-out ablation at theta=${threshold.toFixed(2)}`);
  console.log('| Feature | F1 | Delta | Precision | Recall |');
  console.log('| --- | ---: | ---: | ---: | ---: |');

  const rows = STAGE1_FEATURES.map((feature) => {
    const ablated = predictions.map((prediction) => ({
      ...prediction,
      pAi: rescoreWithoutFeature(prediction, weights, feature.id),
    }));
    const metrics = calculateMetrics(ablated, threshold);
    return {
      id: feature.id,
      metrics,
      delta: metrics.f1 - baseline.f1,
    };
  }).sort((a, b) => a.delta - b.delta);

  for (const row of rows) {
    console.log(
      `| \`${row.id}\` | ${formatMetric(row.metrics.f1)} | ${signedMetric(row.delta)} | ${formatMetric(row.metrics.precision)} | ${formatMetric(row.metrics.recall)} |`,
    );
  }
  console.log('');
}

function calculateMetrics(predictions: Prediction[], threshold: number): Metrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (const prediction of predictions) {
    const predictedAi = prediction.pAi >= threshold;
    if (predictedAi && prediction.label === 'ai') {
      tp += 1;
    } else if (predictedAi && prediction.label === 'human') {
      fp += 1;
    } else if (!predictedAi && prediction.label === 'human') {
      tn += 1;
    } else {
      fn += 1;
    }
  }

  const precision = divide(tp, tp + fp);
  const recall = divide(tp, tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

  return {
    threshold,
    tp,
    fp,
    tn,
    fn,
    precision,
    recall,
    f1,
    falsePositiveRate: divide(fp, fp + tn),
    falseNegativeRate: divide(fn, fn + tp),
  };
}

function sweepFusionWeights(predictions: Prediction[]): FusionSweepRow[] {
  return FUSION_WEIGHTS.map((weight) => ({
    weight,
    metrics: calculateMetrics(
      predictions.map((prediction) => ({
        ...prediction,
        pAi: fuseProbabilities(prediction.pStage1, prediction.pStage2, {
          weightLlm: weight,
          mode: DEFAULT_DETECTION_SETTINGS.fusionMode,
        }),
      })),
      TARGET_THRESHOLD,
    ),
  }));
}

function chooseBestFusionWeight(rows: FusionSweepRow[]): FusionSweepRow {
  return [...rows].sort((left, right) => {
    if (right.metrics.f1 !== left.metrics.f1) {
      return right.metrics.f1 - left.metrics.f1;
    }
    if (right.metrics.precision !== left.metrics.precision) {
      return right.metrics.precision - left.metrics.precision;
    }
    return left.weight - right.weight;
  })[0]!;
}

function rescoreWithoutFeature(
  prediction: Prediction,
  weights: Stage1Weights,
  featureId: string,
): number {
  let z = weights.bias;
  for (const [id, weight] of Object.entries(weights.weights)) {
    if (id === featureId) {
      continue;
    }

    z += weight * (prediction.features[id]?.score ?? 0);
  }

  return sigmoid(z);
}

function topFeatures(prediction: Prediction): string[] {
  return Object.entries(prediction.features)
    .map(([id, output]) => ({
      id,
      contribution: output.score * (weights.weights[id] ?? 0),
      score: output.score,
      evidence: output.evidence,
    }))
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
    .slice(0, 4)
    .map((feature) => {
      const evidence = feature.evidence?.length ? ` evidence=${feature.evidence.join('|')}` : '';
      return `${feature.id}:${feature.score.toFixed(3)}*${(weights.weights[feature.id] ?? 0).toFixed(3)}=${feature.contribution.toFixed(3)}${evidence}`;
    });
}

function toCsv(predictions: Prediction[]): string {
  const featureIds = STAGE1_FEATURES.map((feature) => feature.id);
  const header = [
    'id',
    'label',
    'subreddit',
    'kind',
    'lengthBucket',
    'pAi',
    'pStage1',
    'pStage2',
    'stage',
    'routingReason',
    'model',
    'costUsd',
    'latencyMs',
    ...featureIds.map((id) => `${id}_score`),
    ...featureIds.map((id) => `${id}_raw`),
    'textPreview',
  ];
  const rows = predictions.map((prediction) => [
    prediction.id,
    prediction.label,
    prediction.subreddit,
    prediction.kind,
    prediction.lengthBucket,
    prediction.pAi.toFixed(6),
    prediction.pStage1.toFixed(6),
    prediction.pStage2?.toFixed(6) ?? '',
    prediction.stage ?? '',
    prediction.routingReason ?? '',
    prediction.model ?? '',
    (prediction.costUsd ?? 0).toFixed(6),
    prediction.latencyMs.toFixed(3),
    ...featureIds.map((id) => (prediction.features[id]?.score ?? 0).toFixed(6)),
    ...featureIds.map((id) => (prediction.features[id]?.raw ?? 0).toFixed(6)),
    preview(prediction.text),
  ]);

  return `${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n')}\n`;
}

function loadTestRecords(): BenchmarkRecord[] {
  const fixturesDir = path.join(process.cwd(), 'test', 'fixtures');
  const human = readJsonl<BenchmarkRecord>(path.join(fixturesDir, 'human.jsonl'));
  const ai = readJsonl<BenchmarkRecord>(path.join(fixturesDir, 'ai.jsonl'));
  const split = JSON.parse(
    fs.readFileSync(path.join(fixturesDir, 'split.json'), 'utf8'),
  ) as SplitManifest;
  const byId = new Map([...human, ...ai].map((record) => [record.id, record]));

  return split.test.map((id) => {
    const record = byId.get(id);
    if (!record) {
      throw new Error(`Missing test record ${id}`);
    }

    return record;
  });
}

function readJsonl<T>(filePath: string): T[] {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  return raw.length === 0 ? [] : raw.split(/\r?\n/).map((line) => JSON.parse(line) as T);
}

function percentile(sorted: number[], pct: number): number {
  if (sorted.length === 0) {
    return 0;
  }

  const index = Math.ceil((pct / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, index))] ?? 0;
}

function preview(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 200);
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function divide(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-value));
}

function formatMetric(value: number): string {
  return value.toFixed(3);
}

function signedMetric(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(3)}`;
}

function mustFindTargetMetrics(rows: Metrics[]): Metrics {
  const targetMetrics = rows.find((row) => row.threshold === TARGET_THRESHOLD);
  if (!targetMetrics) {
    throw new Error(`Missing metrics for threshold ${TARGET_THRESHOLD}`);
  }

  return targetMetrics;
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

function numberArg(name: string, fallback: number): number {
  const value = argValue(name);
  if (value === undefined) {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
    throw new Error(`${name} must be a number from 0 to 1.`);
  }

  return parsed;
}

function uniqueSortedThresholds(values: readonly number[]): number[] {
  return [...new Set(values.map((value) => Number(value.toFixed(4))))].sort((a, b) => a - b);
}

function reportBasename(extension: 'csv' | 'md'): string {
  if (runStage2 && TARGET_THRESHOLD === 0.75) {
    return `phase4-default-threshold.${extension}`;
  }

  return `phase2-eval.${extension}`;
}

function todayUtc(date: Date): string {
  return date.toISOString().slice(0, 10).replace(/-/g, '');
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
  private expires = new Map<string, number>();

  constructor(private readonly filePath: string) {
    if (!fs.existsSync(filePath)) {
      return;
    }

    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      values?: Record<string, string>;
      counters?: Record<string, number>;
      expires?: Record<string, number>;
    };
    this.values = new Map(Object.entries(raw.values ?? {}));
    this.counters = new Map(Object.entries(raw.counters ?? {}));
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

await main();
