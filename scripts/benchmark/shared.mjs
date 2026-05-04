import fs from 'node:fs';
import path from 'node:path';

export const FIXTURES_DIR = path.join(process.cwd(), 'test', 'fixtures');
export const HUMAN_PATH = path.join(FIXTURES_DIR, 'human.jsonl');
export const AI_PATH = path.join(FIXTURES_DIR, 'ai.jsonl');
export const SPLIT_PATH = path.join(FIXTURES_DIR, 'split.json');
export const HUMAN_CANDIDATES_PATH = path.join(FIXTURES_DIR, 'human.candidates.jsonl');
export const AI_GENERATED_PATH = path.join(FIXTURES_DIR, 'ai.generated.jsonl');

export const SUBREDDITS = new Set(['askhistorians', 'changemyview', 'relationship_advice']);
export const KINDS = new Set(['post', 'comment']);
export const LABELS = new Set(['human', 'ai']);
export const LENGTH_BUCKETS = new Set(['short', 'medium', 'long']);

export function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) {
    return [];
  }

  const raw = fs.readFileSync(filePath, 'utf8').trim();
  if (raw.length === 0) {
    return [];
  }

  return raw.split(/\r?\n/).map((line, index) => {
    try {
      return JSON.parse(line);
    } catch (error) {
      throw new Error(`${filePath}:${index + 1} is not valid JSON: ${error.message}`);
    }
  });
}

export function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

export function writeJsonl(filePath, records) {
  fs.writeFileSync(
    filePath,
    records.length === 0 ? '' : `${records.map((record) => JSON.stringify(record)).join('\n')}\n`,
  );
}

export function appendJsonl(filePath, record) {
  fs.appendFileSync(filePath, `${JSON.stringify(record)}\n`);
}

export function charLength(record) {
  return typeof record.body === 'string' ? record.body.length : 0;
}

export function bucketForLength(length) {
  if (length >= 80 && length <= 200) {
    return 'short';
  }

  if (length > 200 && length <= 800) {
    return 'medium';
  }

  if (length > 800 && length <= 3000) {
    return 'long';
  }

  return 'out-of-range';
}

export function median(values) {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

export function mean(values) {
  if (values.length === 0) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function seededShuffle(items, seed = 20260503) {
  let state = seed >>> 0;
  const result = [...items];

  for (let i = result.length - 1; i > 0; i -= 1) {
    state = (1664525 * state + 1013904223) >>> 0;
    const j = state % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

export function splitKey(record) {
  return `${record.label}:${record.kind}:${record.lengthBucket}`;
}

export function normalizeText(text) {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}
