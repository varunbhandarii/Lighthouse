import fs from 'node:fs';
import path from 'node:path';

import { scoreText } from '../src/server/detection/stage1/combiner';
import weightsJson from '../src/server/detection/stage1/weights.json';
import type { Stage1Weights } from '../src/server/detection/stage1/combiner';

interface BenchmarkRecord {
  id: string;
  label: 'human' | 'ai';
  subreddit: string;
  kind: 'post' | 'comment';
  body: string;
  lengthBucket: 'short' | 'medium' | 'long';
  sourceUrl?: string;
}

interface SplitManifest {
  test: string[];
}

interface LiveManifestRecord {
  id: string;
  label: 'human' | 'ai';
  subreddit: string;
  originalKind: 'post' | 'comment';
  lengthBucket: string;
  title: string;
  body: string;
  expectedPAi: number;
  expectedPrediction: 'human' | 'ai';
}

interface LiveVerdict {
  contentId: string;
  recordId: string;
  label: 'human' | 'ai';
  pAi: number;
  stage: string;
  latencyMs?: number;
}

const THRESHOLD = 0.7;
const HELD_OUT_BASELINE = {
  precision: 0.85,
  recall: 0.567,
};
const rootDir = process.cwd();
const reportsDir = path.join(rootDir, 'test', 'reports');
const manifestPath = path.join(rootDir, 'test', 'fixtures', 'live-test-manifest.json');
const guidePath = path.join(rootDir, 'docs', 'phase1-live-test.md');
const serverRecordsPath = path.join(rootDir, 'src', 'server', 'liveTest', 'records.json');
const weights = weightsJson as Stage1Weights;
const command = process.argv[2] ?? 'prepare';

if (command === 'prepare') {
  prepareLiveTest();
} else if (command === 'report') {
  reportLiveTest();
} else {
  throw new Error(`Unknown live-test command "${command}". Use prepare or report.`);
}

function prepareLiveTest(): void {
  const records = selectLiveRecords();
  const manifest = records.map((record) => {
    const pAi = scoreText(record.body, weights, {
      subreddit: record.subreddit,
      kind: record.kind,
    }).pAi;

    return {
      id: record.id,
      label: record.label,
      subreddit: record.subreddit,
      originalKind: record.kind,
      lengthBucket: record.lengthBucket,
      title: liveTitle(record),
      body: record.body,
      expectedPAi: round(pAi),
      expectedPrediction: pAi >= THRESHOLD ? 'ai' : 'human',
    } satisfies LiveManifestRecord;
  });

  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.mkdirSync(path.dirname(guidePath), { recursive: true });
  fs.mkdirSync(path.dirname(serverRecordsPath), { recursive: true });
  fs.writeFileSync(
    manifestPath,
    `${JSON.stringify({ threshold: THRESHOLD, records: manifest }, null, 2)}\n`,
  );
  fs.writeFileSync(serverRecordsPath, `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(guidePath, renderGuide(manifest));

  console.log(`Prepared ${manifest.length} live-test posts.`);
  console.log(`Wrote ${manifestPath}`);
  console.log(`Wrote ${serverRecordsPath}`);
  console.log(`Wrote ${guidePath}`);
  printMetrics('Expected local subset', metricsFromManifest(manifest));
}

function reportLiveTest(): void {
  const logsPath = readArg('--logs') ?? path.join(reportsDir, 'live-test.log');
  const manifest = readLiveManifest();
  const verdicts = parseLogVerdicts(readTextFile(logsPath), manifest);
  const metrics = calculateMetrics(verdicts);
  const missing = manifest.filter(
    (record) => !verdicts.some((verdict) => verdict.recordId === record.id),
  );

  console.log('# Phase 1 Live Test Report');
  console.log('');
  console.log(`logs=${logsPath}`);
  console.log(`records=${verdicts.length}/${manifest.length} threshold=${THRESHOLD.toFixed(2)}`);
  printMetrics('Live verdicts', metrics);
  console.log(
    `Against held-out eval: precision delta=${signed(metrics.precision - HELD_OUT_BASELINE.precision)}, recall delta=${signed(metrics.recall - HELD_OUT_BASELINE.recall)}`,
  );

  const latencies = verdicts
    .map((verdict) => verdict.latencyMs)
    .filter((value): value is number => typeof value === 'number')
    .sort((a, b) => a - b);
  if (latencies.length > 0) {
    console.log(
      `Latency: P50=${percentile(latencies, 50).toFixed(3)}ms P95=${percentile(latencies, 95).toFixed(3)}ms P99=${percentile(latencies, 99).toFixed(3)}ms`,
    );
  }

  if (missing.length > 0) {
    console.log('');
    console.log('Missing verdicts:');
    for (const record of missing) {
      console.log(`- ${record.id} ${record.label} ${record.title}`);
    }
  }

  const reportPath = path.join(reportsDir, 'live-test-report.json');
  fs.mkdirSync(reportsDir, { recursive: true });
  fs.writeFileSync(
    reportPath,
    `${JSON.stringify({ threshold: THRESHOLD, metrics, missing, verdicts }, null, 2)}\n`,
  );
  console.log(`Wrote ${reportPath}`);

  if (
    verdicts.length !== manifest.length ||
    Math.abs(metrics.precision - HELD_OUT_BASELINE.precision) > 0.1 ||
    Math.abs(metrics.recall - HELD_OUT_BASELINE.recall) > 0.1 ||
    percentile(latencies, 95) > 800 ||
    percentile(latencies, 99) > 1500
  ) {
    process.exitCode = 1;
  }
}

function selectLiveRecords(): BenchmarkRecord[] {
  const all = readAllBenchmarkRecords();
  const split = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'test', 'fixtures', 'split.json'), 'utf8'),
  ) as SplitManifest;
  const testIds = new Set(split.test);
  const candidates = all
    .filter((record) => testIds.has(record.id) && record.body.length >= 80)
    .map((record) => ({
      record,
      pAi: scoreText(record.body, weights, {
        subreddit: record.subreddit,
        kind: record.kind,
      }).pAi,
    }));
  const human = selectByOperatingPoint(
    candidates.filter((candidate) => candidate.record.label === 'human'),
    { positives: 1, negatives: 9 },
  );
  const ai = selectByOperatingPoint(
    candidates.filter((candidate) => candidate.record.label === 'ai'),
    { positives: 6, negatives: 4 },
  );

  if (human.length !== 10 || ai.length !== 10) {
    throw new Error(
      `Expected 10 human and 10 ai post candidates; got ${human.length}/${ai.length}`,
    );
  }

  return [...human, ...ai].sort((left, right) => left.id.localeCompare(right.id));
}

function selectByOperatingPoint(
  candidates: Array<{ record: BenchmarkRecord; pAi: number }>,
  target: { positives: number; negatives: number },
): BenchmarkRecord[] {
  const positives = candidates
    .filter((candidate) => candidate.pAi >= THRESHOLD)
    .sort((left, right) => left.pAi - right.pAi)
    .slice(0, target.positives);
  const negatives = candidates
    .filter((candidate) => candidate.pAi < THRESHOLD)
    .sort((left, right) => right.pAi - left.pAi)
    .slice(0, target.negatives);

  if (positives.length !== target.positives || negatives.length !== target.negatives) {
    throw new Error(
      `Could not select requested live-test mix; got ${positives.length} positives and ${negatives.length} negatives`,
    );
  }

  return [...positives, ...negatives].map((candidate) => candidate.record);
}

function parseLogVerdicts(logs: string, manifest: LiveManifestRecord[]): LiveVerdict[] {
  const titleByContentId = new Map<string, string>();
  const manifestById = new Map(manifest.map((record) => [record.id, record]));
  const verdicts: LiveVerdict[] = [];

  for (const line of logs.split(/\r?\n/)) {
    const postPayload = parseJsonAfterMarker(line, '[Lighthouse] PostSubmit ');
    if (postPayload) {
      const id = readString(postPayload, 'id');
      const title = readString(postPayload, 'title');
      if (id && title) {
        titleByContentId.set(id, title);
      }
      continue;
    }

    const verdictPayload = parseJsonAfterMarker(line, '[Lighthouse] verdict persisted ');
    if (!verdictPayload) {
      continue;
    }

    const contentId = readString(verdictPayload, 'id');
    const title = contentId ? titleByContentId.get(contentId) : undefined;
    const tag = title ? /^\[LH:([^:\]]+):(human|ai)\]/.exec(title) : undefined;
    if (!contentId || !tag) {
      continue;
    }

    const recordId = tag[1] ?? '';
    const record = manifestById.get(recordId);
    if (!record) {
      continue;
    }

    verdicts.push({
      contentId,
      recordId,
      label: record.label,
      pAi: readNumber(verdictPayload, 'pAi') ?? 0,
      stage: readString(verdictPayload, 'stage') ?? 'UNKNOWN',
      latencyMs: readNumber(verdictPayload, 'latencyMs'),
    });
  }

  return Array.from(new Map(verdicts.map((verdict) => [verdict.recordId, verdict])).values());
}

function renderGuide(records: LiveManifestRecord[]): string {
  const lines = [
    '# Phase 1 Live Test Packet',
    '',
    'Submit these as self posts to `r/LighthouseLab` while `npm.cmd run dev` is running.',
    '',
    'In another PowerShell window, capture logs with:',
    '',
    '```powershell',
    'devvit logs LighthouseLab lighthouse-lh --show-timestamps --since 0m | Tee-Object test/reports/live-test.log',
    '```',
    '',
    'After all 20 verdicts appear, run:',
    '',
    '```powershell',
    'npm.cmd run live:report -- --logs test/reports/live-test.log',
    '```',
    '',
  ];

  records.forEach((record, index) => {
    lines.push(`## ${index + 1}. ${record.id} (${record.label}, from ${record.originalKind})`, '');
    lines.push('Title:', '', fence(record.title), '');
    lines.push('Body:', '', fence(record.body), '');
    lines.push(`Expected local pAi: \`${record.expectedPAi.toFixed(3)}\``, '');
  });

  return `${lines.join('\n')}\n`;
}

function metricsFromManifest(records: LiveManifestRecord[]): ReturnType<typeof calculateMetrics> {
  return calculateMetrics(
    records.map((record) => ({
      contentId: record.id,
      recordId: record.id,
      label: record.label,
      pAi: record.expectedPAi,
      stage: 'LOCAL',
    })),
  );
}

function calculateMetrics(verdicts: Array<Pick<LiveVerdict, 'label' | 'pAi'>>): {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
} {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (const verdict of verdicts) {
    const predictedAi = verdict.pAi >= THRESHOLD;
    if (predictedAi && verdict.label === 'ai') {
      tp += 1;
    } else if (predictedAi && verdict.label === 'human') {
      fp += 1;
    } else if (!predictedAi && verdict.label === 'human') {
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

function readAllBenchmarkRecords(): BenchmarkRecord[] {
  const fixturesDir = path.join(rootDir, 'test', 'fixtures');
  return [
    ...readJsonl<BenchmarkRecord>(path.join(fixturesDir, 'human.jsonl')),
    ...readJsonl<BenchmarkRecord>(path.join(fixturesDir, 'ai.jsonl')),
  ];
}

function readLiveManifest(): LiveManifestRecord[] {
  const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    records: LiveManifestRecord[];
  };
  return raw.records;
}

function readJsonl<T>(filePath: string): T[] {
  const raw = readTextFile(filePath).trim();
  return raw.length === 0 ? [] : raw.split(/\r?\n/).map((line) => JSON.parse(line) as T);
}

function readTextFile(filePath: string): string {
  const bytes = fs.readFileSync(filePath);
  const firstChunk = bytes.subarray(0, Math.min(bytes.length, 200));
  const zeroBytes = firstChunk.filter((byte) => byte === 0).length;

  if (bytes[0] === 0xff || bytes[1] === 0xfe || zeroBytes > firstChunk.length / 4) {
    return bytes.toString('utf16le').replace(/^\uFEFF/, '');
  }

  return bytes.toString('utf8').replace(/^\uFEFF/, '');
}

function liveTitle(record: BenchmarkRecord): string {
  return `[LH:${record.id}:${record.label}] ${record.subreddit} ${record.lengthBucket}`;
}

function parseJsonAfterMarker(line: string, marker: string): Record<string, unknown> | undefined {
  const markerIndex = line.indexOf(marker);
  if (markerIndex < 0) {
    return undefined;
  }

  try {
    const parsed = JSON.parse(line.slice(markerIndex + marker.length)) as unknown;
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function readArg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function readString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

function readNumber(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  return typeof value === 'number' ? value : undefined;
}

function printMetrics(label: string, metrics: ReturnType<typeof calculateMetrics>): void {
  console.log(
    `${label}: precision=${metrics.precision.toFixed(3)} recall=${metrics.recall.toFixed(3)} f1=${metrics.f1.toFixed(3)} tp=${metrics.tp} fp=${metrics.fp} tn=${metrics.tn} fn=${metrics.fn}`,
  );
}

function percentile(sorted: number[], pct: number): number {
  if (sorted.length === 0) {
    return 0;
  }

  const index = Math.ceil((pct / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, index))] ?? 0;
}

function fence(value: string): string {
  return `\`\`\`text\n${value.replace(/```/g, '``\\`')}\n\`\`\``;
}

function divide(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

function signed(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(3)}`;
}

function round(value: number): number {
  return Number(value.toFixed(6));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
