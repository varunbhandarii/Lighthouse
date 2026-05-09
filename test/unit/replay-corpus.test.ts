import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

interface ReplayRecord {
  id: string;
  label: 'human' | 'ai';
  kind: 'post' | 'comment';
  body: string;
  traits?: string[];
}

const fixturePath = path.join(process.cwd(), 'test', 'fixtures', 'replay-1k.jsonl');

describe('load replay corpus', () => {
  it('keeps the documented 1k distribution', () => {
    const records = readJsonl<ReplayRecord>(fixturePath);
    const labels = countBy(records, (record) => record.label);
    const kinds = countBy(records, (record) => record.kind);
    const traits = countBy(
      records.flatMap((record) => record.traits ?? []),
      (trait) => trait,
    );

    expect(records).toHaveLength(1_000);
    expect(labels).toEqual({ human: 800, ai: 200 });
    expect(kinds).toEqual({ comment: 700, post: 300 });
    expect(traits['below-length-gate']).toBe(50);
    expect(traits['deleted-author']).toBe(50);
    expect(traits['markdown-table']).toBe(30);
    expect(traits['code-block']).toBe(30);
    expect(traits['non-english']).toBe(30);
    expect(records.filter((record) => record.body.trim().length < 80)).toHaveLength(50);
  });
});

function readJsonl<T>(filePath: string): T[] {
  const raw = fs.readFileSync(filePath, 'utf8').trim();
  return raw.length === 0 ? [] : raw.split(/\r?\n/).map((line) => JSON.parse(line) as T);
}

function countBy<T>(records: T[], keyFor: (record: T) => string): Record<string, number> {
  return records.reduce<Record<string, number>>((counts, record) => {
    const key = keyFor(record);
    counts[key] = (counts[key] ?? 0) + 1;
    return counts;
  }, {});
}
