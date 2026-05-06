import fs from 'node:fs';
import path from 'node:path';

import { scoreText } from '../src/server/detection/stage1/combiner';
import weightsJson from '../src/server/detection/stage1/weights.json';
import {
  DEFAULT_FUSION_WEIGHT_LLM,
  fuseProbabilities,
} from '../src/server/detection/stage2/fusion';
import { DEFAULT_STAGE2_THRESHOLDS, decide } from '../src/server/detection/stage2/router';
import { DEFAULT_DETECTION_SETTINGS } from '../src/server/settings/defaults';
import type { Stage1Weights } from '../src/server/detection/stage1/combiner';
import type { FusionMode } from '../src/server/settings/defaults';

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

interface Stage2SmokeRecord {
  id: string;
  label: 'human' | 'ai';
  pStage2: number;
}

interface FusionPrediction {
  id: string;
  label: 'human' | 'ai';
  pStage1: number;
  pStage2: number;
  pAi: number;
}

interface Metrics {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
}

const TARGET_THRESHOLD = 0.7;
const REPORT_PATH = path.join(process.cwd(), 'test', 'reports', 'fusion-choice.md');
const STAGE2_REPORT_PATH = path.join(process.cwd(), 'test', 'reports', 'stage2-smoke.md');
const weights = weightsJson as Stage1Weights;

const heldOutRecords = loadTestRecords();
const stage2Rows = parseStage2Smoke(STAGE2_REPORT_PATH);
const stage2ById = new Map(stage2Rows.map((row) => [row.id, row]));
const fusionRecords = heldOutRecords.filter((record) => stage2ById.has(record.id));

const modeRows = (['weighted', 'logit'] as const).map((mode) => {
  const predictions = fusionRecords.map((record) => {
    const pStage1 = scoreRecord(record);
    const pStage2 = stage2ById.get(record.id)?.pStage2;
    if (pStage2 === undefined) {
      throw new Error(`Missing Stage 2 smoke row for ${record.id}`);
    }

    return {
      id: record.id,
      label: record.label,
      pStage1,
      pStage2,
      pAi: fuseProbabilities(pStage1, pStage2, {
        mode,
        weightLlm: DEFAULT_FUSION_WEIGHT_LLM,
      }),
    } satisfies FusionPrediction;
  });

  return {
    mode,
    metrics: calculateMetrics(predictions),
    predictions,
  };
});

const choice = chooseMode(modeRows);
const routingStats = calculateRoutingStats(heldOutRecords);
const report = renderReport(modeRows, choice, routingStats);

fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
fs.writeFileSync(REPORT_PATH, report);
console.log(report);
console.log(`Wrote ${REPORT_PATH}`);

if (routingStats.grayZoneRate > 0.3) {
  process.exitCode = 1;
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

function parseStage2Smoke(filePath: string): Stage2SmokeRecord[] {
  const raw = fs.readFileSync(filePath, 'utf8');
  const rows: Stage2SmokeRecord[] = [];

  for (const line of raw.split(/\r?\n/)) {
    if (!/^\|\s+[ah]_\d+/.test(line)) {
      continue;
    }

    const columns = line
      .split('|')
      .slice(1, -1)
      .map((column) => column.trim());
    const [id, label, , , , pAi] = columns;

    if (!id || (label !== 'human' && label !== 'ai') || !pAi) {
      throw new Error(`Malformed Stage 2 smoke row: ${line}`);
    }

    rows.push({ id, label, pStage2: Number(pAi) });
  }

  if (rows.length === 0) {
    throw new Error(`No Stage 2 rows found in ${filePath}`);
  }

  return rows;
}

function scoreRecord(record: BenchmarkRecord): number {
  return scoreText(record.body, weights, {
    subreddit: record.subreddit,
    kind: record.kind,
  }).pAi;
}

function calculateRoutingStats(records: BenchmarkRecord[]): {
  total: number;
  grayZone: number;
  grayZoneRate: number;
  reasonCounts: Record<string, number>;
  stage1HumanP90: number;
  stage1AiP10: number;
} {
  const reasonCounts: Record<string, number> = {};
  let grayZone = 0;

  for (const record of records) {
    const decision = decide(scoreRecord(record), DEFAULT_STAGE2_THRESHOLDS, {
      stage2Enabled: true,
      budgetOk: true,
      tooShort: record.body.trim().length < DEFAULT_DETECTION_SETTINGS.minBodyLength,
    });
    reasonCounts[decision.reason] = (reasonCounts[decision.reason] ?? 0) + 1;
    if (decision.runStage2) {
      grayZone += 1;
    }
  }

  const humanScores = records
    .filter((record) => record.label === 'human')
    .map(scoreRecord)
    .sort((a, b) => a - b);
  const aiScores = records
    .filter((record) => record.label === 'ai')
    .map(scoreRecord)
    .sort((a, b) => a - b);

  return {
    total: records.length,
    grayZone,
    grayZoneRate: divide(grayZone, records.length),
    reasonCounts,
    stage1HumanP90: percentile(humanScores, 90),
    stage1AiP10: percentile(aiScores, 10),
  };
}

function chooseMode(rows: Array<{ mode: FusionMode; metrics: Metrics }>): FusionMode {
  const sorted = [...rows].sort((left, right) => {
    const byF1 = right.metrics.f1 - left.metrics.f1;
    if (byF1 !== 0) {
      return byF1;
    }

    const byPrecision = right.metrics.precision - left.metrics.precision;
    if (byPrecision !== 0) {
      return byPrecision;
    }

    return left.mode === 'logit' ? -1 : 1;
  });

  return sorted[0]?.mode ?? DEFAULT_DETECTION_SETTINGS.fusionMode;
}

function calculateMetrics(predictions: FusionPrediction[]): Metrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (const prediction of predictions) {
    const predictedAi = prediction.pAi >= TARGET_THRESHOLD;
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

  return { tp, fp, tn, fn, precision, recall, f1 };
}

function renderReport(
  rows: Array<{ mode: FusionMode; metrics: Metrics; predictions: FusionPrediction[] }>,
  choice: FusionMode,
  routingStats: ReturnType<typeof calculateRoutingStats>,
): string {
  const lines = [
    '# Fusion Choice',
    '',
    `weights=${weights.version}`,
    `stage2Sample=${STAGE2_REPORT_PATH}`,
    `threshold=${TARGET_THRESHOLD.toFixed(2)} weightLlm=${DEFAULT_FUSION_WEIGHT_LLM.toFixed(2)}`,
    `chosenMode=${choice}`,
    '',
    '## Fusion Modes',
    '',
    '| Mode | Precision | Recall | F1 | TP | FP | TN | FN |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
  ];

  for (const row of rows) {
    lines.push(
      `| ${row.mode} | ${format(row.metrics.precision)} | ${format(row.metrics.recall)} | ${format(row.metrics.f1)} | ${row.metrics.tp} | ${row.metrics.fp} | ${row.metrics.tn} | ${row.metrics.fn} |`,
    );
  }

  lines.push(
    '',
    '## Routing Defaults',
    '',
    `thresholdLow=${DEFAULT_STAGE2_THRESHOLDS.lo.toFixed(2)} thresholdHigh=${DEFAULT_STAGE2_THRESHOLDS.hi.toFixed(2)}`,
    `heldOutRecords=${routingStats.total} grayZone=${routingStats.grayZone} grayZoneRate=${format(routingStats.grayZoneRate)}`,
    `stage1HumanP90=${routingStats.stage1HumanP90.toFixed(3)} stage1AiP10=${routingStats.stage1AiP10.toFixed(3)}`,
    `reasonCounts=${JSON.stringify(routingStats.reasonCounts)}`,
    '',
    '## Fused Sample',
    '',
    '| ID | Label | Stage 1 | Stage 2 | Weighted | Logit |',
    '| --- | --- | ---: | ---: | ---: | ---: |',
  );

  const weighted = rows.find((row) => row.mode === 'weighted');
  const logit = rows.find((row) => row.mode === 'logit');
  if (!weighted || !logit) {
    throw new Error('Missing fusion mode rows');
  }

  for (const weightedPrediction of weighted.predictions) {
    const logitPrediction = logit.predictions.find(
      (prediction) => prediction.id === weightedPrediction.id,
    );
    if (!logitPrediction) {
      throw new Error(`Missing logit prediction for ${weightedPrediction.id}`);
    }

    lines.push(
      `| ${weightedPrediction.id} | ${weightedPrediction.label} | ${weightedPrediction.pStage1.toFixed(3)} | ${weightedPrediction.pStage2.toFixed(3)} | ${weightedPrediction.pAi.toFixed(3)} | ${logitPrediction.pAi.toFixed(3)} |`,
    );
  }

  return `${lines.join('\n')}\n`;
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

function divide(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

function format(value: number): string {
  return value.toFixed(3);
}
