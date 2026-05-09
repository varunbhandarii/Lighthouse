import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

interface EdgeFixtureRecord {
  id: string;
  case: string;
  body: string;
  notes: string;
  expected: {
    shouldCallStage2: boolean;
    maxLlmContentChars?: number;
  };
}

const fixturePath = path.join(process.cwd(), 'test', 'fixtures', 'edge-cases.jsonl');

describe('edge case fixture', () => {
  it('contains the full 20-case suite with notes', () => {
    const records = readJsonl<EdgeFixtureRecord>(fixturePath);

    expect(records).toHaveLength(20);
    expect(new Set(records.map((record) => record.id)).size).toBe(20);
    expect(records.every((record) => record.notes.trim().length > 0)).toBe(true);
  });

  it('keeps the long-post and non-English cases representative', () => {
    const records = readJsonl<EdgeFixtureRecord>(fixturePath);
    const byCase = new Map(records.map((record) => [record.case, record]));

    expect(byCase.get('very-long')?.body).toHaveLength(32_000);
    expect(byCase.get('very-long')?.expected.maxLlmContentChars).toBe(8 * 1024);
    expect(byCase.get('japanese')?.expected.shouldCallStage2).toBe(true);
    expect(byCase.get('russian')?.expected.shouldCallStage2).toBe(true);
    expect(byCase.get('arabic')?.expected.shouldCallStage2).toBe(true);
  });
});

function readJsonl<T>(filePath: string): T[] {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  return raw.length === 0 ? [] : raw.split(/\r?\n/).map((line) => JSON.parse(line) as T);
}
