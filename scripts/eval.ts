import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

import { scoreText } from '../src/server/detection/stage1/combiner';
import { STAGE1_FEATURES } from '../src/server/detection/stage1/features';
import type { FeatureOutput } from '../src/server/detection/stage1/features';
import weightsJson from '../src/server/detection/stage1/weights.json';
import type { Stage1Weights } from '../src/server/detection/stage1/combiner';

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

const THRESHOLDS = [0.5, 0.7, 0.85] as const;
const TARGET_THRESHOLD = 0.7;
const reportsDir = path.join(process.cwd(), 'test', 'reports');
const csvPath = path.join(reportsDir, 'last-eval.csv');
const runAblation = process.argv.includes('--ablate');
const weights = weightsJson as Stage1Weights;
const predictions = evaluateRecords(loadTestRecords(), weights);
const metrics = THRESHOLDS.map((threshold) => calculateMetrics(predictions, threshold));
const targetMetrics = metrics.find((row) => row.threshold === TARGET_THRESHOLD);

if (!targetMetrics) {
  throw new Error(`Missing metrics for threshold ${TARGET_THRESHOLD}`);
}

fs.mkdirSync(reportsDir, { recursive: true });
fs.writeFileSync(csvPath, toCsv(predictions));

printReport(predictions, metrics, targetMetrics);
printErrors(predictions, TARGET_THRESHOLD);

if (runAblation) {
  printAblation(predictions, weights, TARGET_THRESHOLD);
}

if (targetMetrics.precision < 0.75 || targetMetrics.recall < 0.55) {
  process.exitCode = 1;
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
  console.log(`records=${predictions.length} report=${csvPath}`);
  console.log('');
  console.log('| Threshold | Precision | Recall | F1 | FPR | FNR | TP | FP | TN | FN |');
  console.log('| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const row of rows) {
    console.log(
      `| ${row.threshold.toFixed(2)} | ${formatMetric(row.precision)} | ${formatMetric(row.recall)} | ${formatMetric(row.f1)} | ${formatMetric(row.falsePositiveRate)} | ${formatMetric(row.falseNegativeRate)} | ${row.tp} | ${row.fp} | ${row.tn} | ${row.fn} |`,
    );
  }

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
