import {
  AI_PATH,
  HUMAN_PATH,
  SPLIT_PATH,
  readJsonl,
  seededShuffle,
  splitKey,
  writeJson,
} from './shared.mjs';

const human = readJsonl(HUMAN_PATH);
const ai = readJsonl(AI_PATH);
const all = [...human, ...ai];

if (human.length !== 100 || ai.length !== 100) {
  console.error(
    'Cannot create split until human.jsonl and ai.jsonl each contain exactly 100 records.',
  );
  process.exit(1);
}

const groups = new Map();
for (const record of all) {
  const key = splitKey(record);
  const records = groups.get(key) ?? [];
  records.push(record);
  groups.set(key, records);
}

const train = [];
const test = [];

for (const [key, records] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  const shuffled = seededShuffle(records, hashString(key));
  const testCount = Math.round(records.length * 0.3);
  test.push(...shuffled.slice(0, testCount).map((record) => record.id));
  train.push(...shuffled.slice(testCount).map((record) => record.id));
}

const manifest = {
  version: 1,
  seed: 20260503,
  strategy: 'stratified by label, kind, and lengthBucket',
  counts: {
    train: train.length,
    test: test.length,
  },
  train: train.sort(),
  test: test.sort(),
};

writeJson(SPLIT_PATH, manifest);
console.log(`Wrote ${SPLIT_PATH}`);
console.log(`train=${manifest.counts.train}, test=${manifest.counts.test}`);

if (manifest.counts.train !== 140 || manifest.counts.test !== 60) {
  console.warn('Expected train=140 and test=60. Check source distribution.');
}

function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
