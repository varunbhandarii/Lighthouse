import fs from 'node:fs';
import path from 'node:path';

import { buildPrompt, PROMPT_VERSION } from '../src/server/detection/stage2/prompts';
import { gemini } from '../src/server/detection/stage2/providers';
import {
  STAGE2_RESPONSE_JSON_SCHEMA,
  parseStage2ResponseText,
} from '../src/server/detection/stage2/schemas';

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

interface SmokePrediction {
  id: string;
  label: 'human' | 'ai';
  subreddit: string;
  kind: 'post' | 'comment';
  lengthBucket: string;
  pAi: number;
  verdictLabel: string;
  evidence: string[];
  latencyMs: number;
  costUsd: number;
  model: string;
  parseRetries: number;
}

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const THRESHOLD = 0.7;
const REPORT_PATH = path.join(process.cwd(), 'test', 'reports', 'stage2-smoke.md');

if (!GEMINI_API_KEY) {
  console.error('Missing GEMINI_API_KEY.');
  console.error('Example: $env:GEMINI_API_KEY = "..." ; npm.cmd run stage2:smoke');
  process.exit(1);
}

const records = selectSmokeRecords(loadTestRecords());
const predictions: SmokePrediction[] = [];

for (const record of records) {
  const { parsed, response, parseRetries } = await callAndParse(record);

  predictions.push({
    id: record.id,
    label: record.label,
    subreddit: record.subreddit,
    kind: record.kind,
    lengthBucket: record.lengthBucket,
    pAi: parsed.p_ai,
    verdictLabel: parsed.verdict_label,
    evidence: parsed.evidence,
    latencyMs: response.latencyMs,
    costUsd: response.costUsd,
    model: response.model,
    parseRetries,
  });

  console.log(
    `${record.id} ${record.label} p_ai=${parsed.p_ai.toFixed(3)} ${parsed.verdict_label} ${response.latencyMs.toFixed(0)}ms retries=${parseRetries}`,
  );
}

const metrics = calculateMetrics(predictions);
const report = renderReport(predictions, metrics);

fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
fs.writeFileSync(REPORT_PATH, report);
console.log('');
console.log(report);
console.log(`Wrote ${REPORT_PATH}`);

if (metrics.precision < 0.8 || metrics.recall < 0.7) {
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

function selectSmokeRecords(records: BenchmarkRecord[]): BenchmarkRecord[] {
  const ai = records.filter((record) => record.label === 'ai').slice(0, 10);
  const human = records.filter((record) => record.label === 'human').slice(0, 10);
  return [...ai, ...human].sort((left, right) => left.id.localeCompare(right.id));
}

async function callAndParse(record: BenchmarkRecord): Promise<{
  parsed: ReturnType<typeof parseStage2ResponseText>;
  response: Awaited<ReturnType<typeof gemini.call>>;
  parseRetries: number;
}> {
  const basePrompt = buildPrompt(record.body, record.kind, record.subreddit);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await gemini.call(
      {
        prompt:
          attempt === 0
            ? basePrompt
            : `${basePrompt}\n\nReturn exactly one JSON object. Start with { and end with }. No prose, no Markdown, no labels. Evidence items must be short verbatim fragments under 120 characters; do not quote a full sentence or question.`,
        maxTokens: 512,
        temperature: 0,
        timeoutMs: 10_000,
        responseSchema: STAGE2_RESPONSE_JSON_SCHEMA,
        thinkingBudget: 0,
      },
      GEMINI_API_KEY,
    );

    try {
      return {
        parsed: parseStage2ResponseText(response.text),
        response,
        parseRetries: attempt,
      };
    } catch (error) {
      console.warn(
        `${record.id} parse failed on attempt ${attempt + 1}: ${error instanceof Error ? error.message : String(error)}`,
      );
      console.warn(`raw: ${preview(response.text)}`);

      if (attempt === 1) {
        throw error;
      }
    }
  }

  throw new Error(`Unreachable parse path for ${record.id}`);
}

function readJsonl<T>(filePath: string): T[] {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  return raw.length === 0 ? [] : raw.split(/\r?\n/).map((line) => JSON.parse(line) as T);
}

function calculateMetrics(predictions: SmokePrediction[]): {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
  totalCostUsd: number;
} {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (const prediction of predictions) {
    const predictedAi = prediction.pAi >= THRESHOLD;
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
  const totalCostUsd = predictions.reduce((sum, prediction) => sum + prediction.costUsd, 0);

  return { tp, fp, tn, fn, precision, recall, f1, totalCostUsd };
}

function renderReport(
  predictions: SmokePrediction[],
  metrics: ReturnType<typeof calculateMetrics>,
): string {
  const latencies = predictions.map((prediction) => prediction.latencyMs).sort((a, b) => a - b);
  const lines = [
    '# Stage 2 Prompt Smoke',
    '',
    `promptVersion=${PROMPT_VERSION}`,
    `provider=gemini model=${predictions[0]?.model ?? 'n/a'}`,
    `records=${predictions.length} threshold=${THRESHOLD.toFixed(2)}`,
    `precision=${format(metrics.precision)} recall=${format(metrics.recall)} f1=${format(metrics.f1)} tp=${metrics.tp} fp=${metrics.fp} tn=${metrics.tn} fn=${metrics.fn}`,
    `latencyP50Ms=${percentile(latencies, 50).toFixed(1)} latencyP95Ms=${percentile(latencies, 95).toFixed(1)}`,
    `totalCostUsd=${metrics.totalCostUsd.toFixed(6)}`,
    '',
    '| ID | Label | Subreddit | Kind | Bucket | p_ai | Verdict | Evidence |',
    '| --- | --- | --- | --- | --- | ---: | --- | --- |',
  ];

  for (const prediction of predictions) {
    lines.push(
      `| ${prediction.id} | ${prediction.label} | ${prediction.subreddit} | ${prediction.kind} | ${prediction.lengthBucket} | ${prediction.pAi.toFixed(3)} | ${prediction.verdictLabel} | ${prediction.evidence.map(escapeCell).join('<br>')} |`,
    );
  }

  return `${lines.join('\n')}\n`;
}

function percentile(sorted: number[], pct: number): number {
  if (sorted.length === 0) {
    return 0;
  }

  const index = Math.ceil((pct / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, index))] ?? 0;
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function preview(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 500);
}

function divide(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

function format(value: number): string {
  return value.toFixed(3);
}
