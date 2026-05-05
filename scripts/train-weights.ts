import fs from 'node:fs';
import path from 'node:path';

import { STAGE1_FEATURES } from '../src/server/detection/stage1/features';
import type { FeatureContext } from '../src/server/detection/stage1/features';

interface BenchmarkRecord {
  id: string;
  label: 'human' | 'ai';
  subreddit: string;
  kind: 'post' | 'comment';
  body: string;
}

interface SplitManifest {
  train: string[];
}

const EPOCHS = 200;
const LEARNING_RATE = 0.1;
const L2 = 0.01;
const BATCH_SIZE = 20;
const SHUFFLE_SEED = 20260504;
const OPERATING_POINT_BIAS_OFFSET = 0.15;

const fixturesDir = path.join(process.cwd(), 'test', 'fixtures');
const outPath = path.join(process.cwd(), 'src', 'server', 'detection', 'stage1', 'weights.json');

const records = loadTrainRecords();
const featureOrder = STAGE1_FEATURES.map((feature) => feature.id);
const design = records.map((record) =>
  STAGE1_FEATURES.map((feature) => feature.extract(record.body, contextFor(record)).score),
);
const labels = records.map((record) => (record.label === 'ai' ? 1 : 0));
const trained = trainLogisticRegression(design, labels);
const calibratedBias = trained.bias + OPERATING_POINT_BIAS_OFFSET;
const metrics = evaluate(design, labels, trained.weights, calibratedBias);
const weightMap = Object.fromEntries(
  featureOrder.map((id, index) => [id, round(trained.weights[index] ?? 0)]),
);
const artifact = {
  version: 'w1.0',
  trainedAt: new Date().toISOString(),
  bias: round(calibratedBias),
  weights: weightMap,
  featureOrder,
  metrics: {
    trainAccuracy: round(metrics.accuracy),
    trainLogLoss: round(metrics.logLoss),
  },
};

fs.writeFileSync(outPath, `${JSON.stringify(artifact, null, 2)}\n`);

console.log(`Trained ${records.length} records with ${featureOrder.length} features.`);
console.log(
  `accuracy=${metrics.accuracy.toFixed(3)} logLoss=${metrics.logLoss.toFixed(3)} bias=${calibratedBias.toFixed(3)}`,
);
for (const [id, weight] of Object.entries(weightMap)) {
  console.log(`${id}=${weight.toFixed(6)}`);
}
console.log(`Wrote ${outPath}`);

if (metrics.accuracy < 0.85) {
  process.exitCode = 1;
}

function trainLogisticRegression(
  design: number[][],
  labels: number[],
): { weights: number[]; bias: number } {
  const weights = Array.from({ length: design[0]?.length ?? 0 }, () => 0);
  let bias = 0;

  for (let epoch = 0; epoch < EPOCHS; epoch += 1) {
    const order = shuffledIndexes(design.length, SHUFFLE_SEED + epoch);
    for (let start = 0; start < order.length; start += BATCH_SIZE) {
      const indexes = order.slice(start, start + BATCH_SIZE);
      const batchX = indexes.map((index) => design[index] ?? []);
      const batchY = indexes.map((index) => labels[index] ?? 0);
      const gradWeights = Array.from({ length: weights.length }, () => 0);
      let gradBias = 0;

      for (let row = 0; row < batchX.length; row += 1) {
        const predicted = sigmoid(dot(batchX[row] ?? [], weights) + bias);
        const error = predicted - (batchY[row] ?? 0);
        gradBias += error;

        for (let col = 0; col < weights.length; col += 1) {
          gradWeights[col] = (gradWeights[col] ?? 0) + error * (batchX[row]?.[col] ?? 0);
        }
      }

      for (let col = 0; col < weights.length; col += 1) {
        const regularization = L2 * (weights[col] ?? 0);
        weights[col] =
          (weights[col] ?? 0) -
          LEARNING_RATE * ((gradWeights[col] ?? 0) / batchX.length + regularization);
      }
      bias -= LEARNING_RATE * (gradBias / batchX.length);
    }
  }

  return { weights, bias };
}

function evaluate(
  design: number[][],
  labels: number[],
  weights: number[],
  bias: number,
): { accuracy: number; logLoss: number } {
  let correct = 0;
  let loss = 0;

  for (let index = 0; index < design.length; index += 1) {
    const label = labels[index] ?? 0;
    const probability = clampProbability(sigmoid(dot(design[index] ?? [], weights) + bias));
    correct += Number((probability >= 0.5 ? 1 : 0) === label);
    loss += -(label * Math.log(probability) + (1 - label) * Math.log(1 - probability));
  }

  return {
    accuracy: correct / labels.length,
    logLoss: loss / labels.length,
  };
}

function loadTrainRecords(): BenchmarkRecord[] {
  const human = readJsonl<BenchmarkRecord>(path.join(fixturesDir, 'human.jsonl'));
  const ai = readJsonl<BenchmarkRecord>(path.join(fixturesDir, 'ai.jsonl'));
  const split = JSON.parse(
    fs.readFileSync(path.join(fixturesDir, 'split.json'), 'utf8'),
  ) as SplitManifest;
  const byId = new Map([...human, ...ai].map((record) => [record.id, record]));

  return split.train.map((id) => {
    const record = byId.get(id);
    if (!record) {
      throw new Error(`Missing train record ${id}`);
    }

    return record;
  });
}

function readJsonl<T>(filePath: string): T[] {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  return raw.length === 0 ? [] : raw.split(/\r?\n/).map((line) => JSON.parse(line) as T);
}

function contextFor(record: BenchmarkRecord): FeatureContext {
  return {
    subreddit: record.subreddit,
    kind: record.kind,
  };
}

function dot(left: number[], right: number[]): number {
  return left.reduce((sum, value, index) => sum + value * (right[index] ?? 0), 0);
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-value));
}

function clampProbability(value: number): number {
  return Math.min(1 - 1e-12, Math.max(1e-12, value));
}

function shuffledIndexes(length: number, seed: number): number[] {
  const indexes = Array.from({ length }, (_, index) => index);
  let state = seed;

  for (let index = indexes.length - 1; index > 0; index -= 1) {
    state = (1664525 * state + 1013904223) >>> 0;
    const swapIndex = state % (index + 1);
    const value = indexes[index] ?? 0;
    indexes[index] = indexes[swapIndex] ?? 0;
    indexes[swapIndex] = value;
  }

  return indexes;
}

function round(value: number): number {
  return Number(value.toFixed(6));
}
