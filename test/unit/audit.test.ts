import { describe, expect, it } from 'vitest';

import { appendAudit, tailAudit } from '../../src/server/storage/audit';

describe('audit log', () => {
  it('appends entries, trims the list, and reads newest first', async () => {
    const redis = createRedis();

    for (let i = 0; i < 100; i += 1) {
      await appendAudit(redis, 'LighthouseLab', {
        type: 'FEEDBACK',
        ts: i,
        actor: `u/mod${i}`,
        contentId: `t3_${i}`,
      });
    }

    await expect(tailAudit(redis, 'LighthouseLab', 50)).resolves.toEqual(
      Array.from({ length: 50 }, (_, index) => {
        const n = 99 - index;
        return {
          type: 'FEEDBACK',
          ts: n,
          actor: `u/mod${n}`,
          contentId: `t3_${n}`,
        };
      }),
    );
    expect(redis.trimCalls).toEqual([]);
  });

  it('trims oldest entries once the cap is exceeded', async () => {
    const redis = createRedis({ maxCount: 10_001 });

    await appendAudit(redis, 'LighthouseLab', {
      type: 'FEEDBACK',
      ts: 1,
    });

    expect(redis.trimCalls).toEqual([['lh:audit:LighthouseLab', 0, 0]]);
  });
});

function createRedis(options: { maxCount?: number } = {}) {
  const sets = new Map<string, Array<{ member: string; score: number }>>();

  return {
    trimCalls: [] as Array<[string, number, number]>,
    async zAdd(key: string, row: { member: string; score: number }) {
      sets.set(key, [...(sets.get(key) ?? []), row]);
    },
    async zCard(key: string) {
      return options.maxCount ?? sets.get(key)?.length ?? 0;
    },
    async zRemRangeByRank(key: string, start: number, stop: number) {
      this.trimCalls.push([key, start, stop]);
      const rows = [...(sets.get(key) ?? [])].sort((a, b) => a.score - b.score);
      rows.splice(start, stop - start + 1);
      sets.set(key, rows);
    },
    async zRange(key: string, start: number, stop: number) {
      return [...(sets.get(key) ?? [])].sort((a, b) => b.score - a.score).slice(start, stop + 1);
    },
  };
}
