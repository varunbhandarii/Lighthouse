import { SUBREDDITS, bucketForLength, charLength, seededShuffle } from './shared.mjs';

export const HUMAN_LENGTH_TARGETS = {
  short: 30,
  medium: 40,
  long: 30,
};

export const HUMAN_SUBREDDIT_TARGETS = {
  askhistorians: 34,
  changemyview: 33,
  relationship_advice: 33,
};

const POST_TARGET = 30;
const POST_BUCKET_TARGETS = {
  short: 9,
  medium: 12,
  long: 9,
};

export function selectHumanRecords(candidates, count = 100, matchRecords = []) {
  const usable = seededShuffle(
    candidates.filter((candidate) => isUsableHumanCandidate(candidate)),
    20260504,
  ).sort((a, b) => qualityScore(b, matchRecords) - qualityScore(a, matchRecords));

  const selected = [];
  const used = new Set();
  const bucketCounts = { short: 0, medium: 0, long: 0 };
  const postBucketCounts = { short: 0, medium: 0, long: 0 };
  const subredditCounts = Object.fromEntries([...SUBREDDITS].map((subreddit) => [subreddit, 0]));
  let postCount = 0;

  for (const [bucket, target] of Object.entries(HUMAN_LENGTH_TARGETS)) {
    while (bucketCounts[bucket] < target) {
      const preferPost =
        postCount < POST_TARGET && postBucketCounts[bucket] < POST_BUCKET_TARGETS[bucket];
      const next = pickCandidate(usable, {
        bucket,
        kind: preferPost ? 'post' : 'comment',
        selected,
        used,
        subredditCounts,
      });

      if (!next) {
        break;
      }

      selected.push(next);
      used.add(uniqueKey(next));
      bucketCounts[next.lengthBucket] += 1;
      subredditCounts[next.subreddit] += 1;

      if (next.kind === 'post') {
        postCount += 1;
        postBucketCounts[next.lengthBucket] += 1;
      }
    }
  }

  if (selected.length < count) {
    for (const candidate of usable) {
      if (selected.length >= count) {
        break;
      }

      if (used.has(uniqueKey(candidate))) {
        continue;
      }

      selected.push(candidate);
      used.add(uniqueKey(candidate));
    }
  }

  return selected.slice(0, count).map((record, index) => ({
    ...record,
    id: `h_${String(index + 1).padStart(3, '0')}`,
  }));
}

export function summarizeRecords(records) {
  return records.reduce(
    (counts, record) => {
      counts.total += 1;
      counts.buckets[record.lengthBucket] = (counts.buckets[record.lengthBucket] ?? 0) + 1;
      counts.subreddits[record.subreddit] = (counts.subreddits[record.subreddit] ?? 0) + 1;
      counts.kinds[record.kind] = (counts.kinds[record.kind] ?? 0) + 1;
      return counts;
    },
    { total: 0, buckets: {}, subreddits: {}, kinds: {} },
  );
}

export function printRecordSummary(label, records) {
  const summary = summarizeRecords(records);
  console.log(`\n${label}: ${summary.total}`);
  console.log(`  buckets: ${JSON.stringify(summary.buckets)}`);
  console.log(`  subreddits: ${JSON.stringify(summary.subreddits)}`);
  console.log(`  kinds: ${JSON.stringify(summary.kinds)}`);
}

function pickCandidate(candidates, { bucket, kind, used, subredditCounts }) {
  return (
    findCandidate(candidates, { bucket, kind, used, subredditCounts, respectSubreddits: true }) ??
    findCandidate(candidates, { bucket, kind, used, subredditCounts, respectSubreddits: false }) ??
    findCandidate(candidates, { bucket, used, subredditCounts, respectSubreddits: true }) ??
    findCandidate(candidates, { bucket, used, subredditCounts, respectSubreddits: false })
  );
}

function findCandidate(candidates, { bucket, kind, used, subredditCounts, respectSubreddits }) {
  return candidates.find((candidate) => {
    if (used.has(uniqueKey(candidate)) || candidate.lengthBucket !== bucket) {
      return false;
    }

    if (kind && candidate.kind !== kind) {
      return false;
    }

    return (
      !respectSubreddits ||
      subredditCounts[candidate.subreddit] < HUMAN_SUBREDDIT_TARGETS[candidate.subreddit]
    );
  });
}

function isUsableHumanCandidate(candidate) {
  return (
    candidate?.label === 'human' &&
    SUBREDDITS.has(candidate.subreddit) &&
    (candidate.kind === 'post' || candidate.kind === 'comment') &&
    candidate.lengthBucket === bucketForLength(charLength(candidate)) &&
    typeof candidate.sourceUrl === 'string' &&
    candidate.sourceUrl.startsWith('https://www.reddit.com/r/')
  );
}

function uniqueKey(record) {
  return record.sourceUrl || record.body;
}

function qualityScore(record, matchRecords) {
  const length = record.body.length;
  const target = targetLength(record, matchRecords);
  const distancePenalty = Math.abs(length - target) * 20;
  const postBonus = record.kind === 'post' ? 5000 : 0;
  const subredditBonus = record.subreddit === 'askhistorians' ? 700 : 0;
  const longEnoughBonus = length > 180 ? 100 : 0;
  return postBonus + subredditBonus + longEnoughBonus - distancePenalty;
}

function targetLength(record, matchRecords) {
  const matching = matchRecords.filter((match) => match.lengthBucket === record.lengthBucket);

  if (matching.length === 0) {
    return record.body.length;
  }

  return matching.reduce((sum, match) => sum + charLength(match), 0) / matching.length;
}
