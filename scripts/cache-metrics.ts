import { cacheMetricsSnapshot } from '../src/server/detection/stage2/cache';

const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key, value = ''] = arg.replace(/^--/, '').split('=');
    return [key, value] as const;
  }),
);

const subreddit = args.get('sub') ?? 'LighthouseLab';
const day = args.get('day');
const hits = Number(args.get('hits') ?? 0);
const misses = Number(args.get('misses') ?? 0);
const date = day ? parseDay(day) : new Date();
const snapshot = cacheMetricsSnapshot(subreddit, hits, misses, date);

console.log(JSON.stringify(snapshot, null, 2));

function parseDay(day: string): Date {
  if (!/^\d{8}$/.test(day)) {
    throw new Error('Use --day=yyyymmdd, for example --day=20260506.');
  }

  return new Date(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}T00:00:00.000Z`);
}
