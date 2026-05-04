import fs from 'node:fs';
import path from 'node:path';

import { STAGE1_FEATURES } from '../src/server/detection/stage1/features';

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

const fixturesDir = path.join(process.cwd(), 'test', 'fixtures');
const reportsDir = path.join(process.cwd(), 'test', 'reports');

const human = readJsonl<BenchmarkRecord>(path.join(fixturesDir, 'human.jsonl'));
const ai = readJsonl<BenchmarkRecord>(path.join(fixturesDir, 'ai.jsonl'));
const split = JSON.parse(
  fs.readFileSync(path.join(fixturesDir, 'split.json'), 'utf8'),
) as SplitManifest;
const byId = new Map([...human, ...ai].map((record) => [record.id, record]));
const train = split.train
  .map((id) => byId.get(id))
  .filter((record): record is BenchmarkRecord => Boolean(record));

const rows = STAGE1_FEATURES.map((feature) => {
  const scored = train.map((record) => ({
    id: record.id,
    label: record.label,
    score: feature.extract(record.body, {
      subreddit: record.subreddit,
      kind: record.kind,
    }).score,
  }));

  const humanScores = scored
    .filter((record) => record.label === 'human')
    .map((record) => record.score);
  const aiScores = scored.filter((record) => record.label === 'ai').map((record) => record.score);
  const best = bestThreshold(scored);

  return {
    id: feature.id,
    weight: feature.weight,
    auc: aucRoc(humanScores, aiScores),
    humanMean: mean(humanScores),
    aiMean: mean(aiScores),
    bestThreshold: best.threshold,
    bestF1: best.f1,
  };
});

const strongCount = rows.filter((row) => row.auc >= 0.6).length;
const report = [
  '# Individual Feature Report',
  '',
  `Generated from the 140-item train split in \`test/fixtures/split.json\`.`,
  '',
  `Features with AUC >= 0.60: **${strongCount} / ${rows.length}**`,
  '',
  '| Feature | Weight | AUC-ROC | Human Mean | AI Mean | Best Threshold | Best F1 |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  ...rows.map(
    (row) =>
      `| \`${row.id}\` | ${row.weight.toFixed(2)} | ${row.auc.toFixed(3)} | ${row.humanMean.toFixed(3)} | ${row.aiMean.toFixed(3)} | ${row.bestThreshold.toFixed(3)} | ${row.bestF1.toFixed(3)} |`,
  ),
  '',
  'AUC treats higher feature scores as more AI-like.',
  '',
].join('\n');

fs.mkdirSync(reportsDir, { recursive: true });
const outPath = path.join(reportsDir, 'features-individual.md');
fs.writeFileSync(outPath, report);
console.log(report);
console.log(`Wrote ${outPath}`);

if (strongCount < 8) {
  process.exitCode = 1;
}

function readJsonl<T>(filePath: string): T[] {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (raw.length === 0) {
    return [];
  }

  return raw.split(/\r?\n/).map((line) => JSON.parse(line) as T);
}

function mean(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function aucRoc(humanScores: number[], aiScores: number[]): number {
  let wins = 0;
  let pairs = 0;

  for (const aiScore of aiScores) {
    for (const humanScore of humanScores) {
      pairs += 1;
      if (aiScore > humanScore) {
        wins += 1;
      } else if (aiScore === humanScore) {
        wins += 0.5;
      }
    }
  }

  return pairs === 0 ? 0 : wins / pairs;
}

function bestThreshold(scored: Array<{ label: 'human' | 'ai'; score: number }>): {
  threshold: number;
  f1: number;
} {
  const thresholds = Array.from(new Set(scored.map((record) => record.score))).sort(
    (a, b) => b - a,
  );
  thresholds.push(0, 1);
  let best = { threshold: 0, f1: 0 };

  for (const threshold of thresholds) {
    let tp = 0;
    let fp = 0;
    let fn = 0;

    for (const record of scored) {
      const predictedAi = record.score >= threshold;
      if (predictedAi && record.label === 'ai') {
        tp += 1;
      } else if (predictedAi && record.label === 'human') {
        fp += 1;
      } else if (!predictedAi && record.label === 'ai') {
        fn += 1;
      }
    }

    const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

    if (f1 > best.f1) {
      best = { threshold, f1 };
    }
  }

  return best;
}
