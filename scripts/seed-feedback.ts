import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { seedValidationFeedback } from '../src/server/validation/feedbackSeed';

const args = new Map<string, string | boolean>();
for (let i = 2; i < process.argv.length; i += 1) {
  const arg = process.argv[i]!;
  if (!arg.startsWith('--')) {
    continue;
  }
  const [name, inlineValue] = arg.slice(2).split('=', 2);
  const next = process.argv[i + 1];
  if (inlineValue !== undefined) {
    args.set(name, inlineValue);
  } else if (next && !next.startsWith('--')) {
    args.set(name, next);
    i += 1;
  } else {
    args.set(name, true);
  }
}

const subredditName = stringArg('sub', 'LighthouseLab');
const count = numberArg('count', 80);
const now = numberArg('now', Date.now());
const redis = createMemoryRedis();
const summary = await seedValidationFeedback(redis, subredditName, {
  count,
  now,
  moderator: 'validation-seed',
});

const reportPath = path.resolve('test/reports/feedback-seed-report.json');
mkdirSync(path.dirname(reportPath), { recursive: true });
writeFileSync(
  reportPath,
  `${JSON.stringify(
    {
      summary,
      note: 'Local dry run. Use the subreddit menu item "Lighthouse: Seed feedback" to write the same shape of data into Devvit Redis.',
    },
    null,
    2,
  )}\n`,
);

console.log(`# Lighthouse feedback seed`);
console.log(`subreddit=${summary.subredditName}`);
console.log(`feedbackEvents=${summary.feedbackEvents}`);
console.log(`posteriorUpdates=${summary.posteriorUpdates}`);
console.log(`flaggedCount=${summary.flaggedCount}`);
console.log(`yes=${summary.yesCount} no=${summary.noCount} unsure=${summary.unsureCount}`);
console.log(
  `topAuthors=${summary.topAuthors.map((author) => `${author.authorName}:${author.count}`).join(', ')}`,
);
console.log(`wrote=${reportPath}`);
console.log('');
console.log(
  'For live playtest data, open the subreddit mod menu and run "Lighthouse: Seed feedback".',
);

function stringArg(name: string, fallback: string): string {
  const value = args.get(name);
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
}

function numberArg(name: string, fallback: number): number {
  const value = args.get(name);
  if (typeof value !== 'string') {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function createMemoryRedis() {
  const strings = new Map<string, string>();
  const hashes = new Map<string, Record<string, string>>();
  const sets = new Map<string, Array<{ member: string; score: number }>>();

  return {
    async get(key: string) {
      return strings.get(key);
    },
    async set(key: string, value: string) {
      strings.set(key, value);
    },
    async expire() {
      return undefined;
    },
    async hGetAll(key: string) {
      return hashes.get(key) ?? {};
    },
    async hSet(key: string, fieldValues: Record<string, string>) {
      hashes.set(key, { ...(hashes.get(key) ?? {}), ...fieldValues });
    },
    async hSetNX(key: string, field: string, value: string) {
      const hash = hashes.get(key) ?? {};
      if (hash[field] !== undefined) {
        hashes.set(key, hash);
        return 0;
      }
      hashes.set(key, { ...hash, [field]: value });
      return 1;
    },
    async hIncrBy(key: string, field: string, increment: number) {
      const hash = hashes.get(key) ?? {};
      const next = (Number(hash[field]) || 0) + increment;
      hashes.set(key, { ...hash, [field]: String(next) });
      return next;
    },
    async zAdd(key: string, row: { member: string; score: number }) {
      sets.set(key, [...(sets.get(key) ?? []), row]);
    },
    async zIncrBy(key: string, member: string, value: number) {
      const rows = [...(sets.get(key) ?? [])];
      const existing = rows.find((row) => row.member === member);
      if (existing) {
        existing.score += value;
      } else {
        rows.push({ member, score: value });
      }
      sets.set(key, rows);
    },
    async zCard(key: string) {
      return sets.get(key)?.length ?? 0;
    },
    async zRemRangeByRank(key: string, start: number, stop: number) {
      const rows = [...(sets.get(key) ?? [])].sort((a, b) => a.score - b.score);
      rows.splice(start, stop - start + 1);
      sets.set(key, rows);
    },
    async zRemRangeByScore(key: string, min: number, max: number) {
      sets.set(
        key,
        (sets.get(key) ?? []).filter((row) => row.score < min || row.score > max),
      );
    },
  };
}
