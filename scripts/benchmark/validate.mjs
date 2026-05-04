import {
  AI_PATH,
  HUMAN_PATH,
  KINDS,
  LABELS,
  LENGTH_BUCKETS,
  SUBREDDITS,
  bucketForLength,
  charLength,
  mean,
  median,
  readJsonl,
} from './shared.mjs';

const EXPECTED_COUNTS = {
  human: 100,
  ai: 100,
};

const EXPECTED_BUCKET_COUNTS = {
  short: 30,
  medium: 40,
  long: 30,
};

const errors = [];
const warnings = [];

const human = readJsonl(HUMAN_PATH);
const ai = readJsonl(AI_PATH);
const all = [...human, ...ai];

validateFile(human, 'human', HUMAN_PATH);
validateFile(ai, 'ai', AI_PATH);
validateIds(all);
validateLengthBalance(human, ai);

if (errors.length > 0) {
  console.error('Benchmark validation failed:');
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

console.log('Benchmark validation passed.');
printSummary('human', human);
printSummary('ai', ai);

if (warnings.length > 0) {
  console.log('\nWarnings:');
  for (const warning of warnings) {
    console.log(`- ${warning}`);
  }
}

function validateFile(records, expectedLabel, filePath) {
  if (records.length !== EXPECTED_COUNTS[expectedLabel]) {
    errors.push(
      `${filePath} must contain exactly ${EXPECTED_COUNTS[expectedLabel]} records; found ${records.length}.`,
    );
  }

  const bucketCounts = { short: 0, medium: 0, long: 0 };
  const kindCounts = { post: 0, comment: 0 };
  const subredditCounts = { askhistorians: 0, changemyview: 0, relationship_advice: 0 };
  let adversarialCount = 0;

  for (const [index, record] of records.entries()) {
    const line = `${filePath}:${index + 1}`;
    validateRecord(record, expectedLabel, line);

    if (LENGTH_BUCKETS.has(record.lengthBucket)) {
      bucketCounts[record.lengthBucket] += 1;
    }

    if (KINDS.has(record.kind)) {
      kindCounts[record.kind] += 1;
    }

    if (SUBREDDITS.has(record.subreddit)) {
      subredditCounts[record.subreddit] += 1;
    }

    if (record.adversarial === true) {
      adversarialCount += 1;
    }
  }

  for (const [bucket, count] of Object.entries(EXPECTED_BUCKET_COUNTS)) {
    if (records.length === EXPECTED_COUNTS[expectedLabel] && bucketCounts[bucket] !== count) {
      errors.push(
        `${filePath} must contain ${count} ${bucket} records; found ${bucketCounts[bucket]}.`,
      );
    }
  }

  if (records.length === EXPECTED_COUNTS[expectedLabel]) {
    if (kindCounts.post < 20 || kindCounts.post > 40) {
      warnings.push(`${filePath} has ${kindCounts.post} posts; target is about 30.`);
    }

    for (const [subreddit, count] of Object.entries(subredditCounts)) {
      if (count < 25 || count > 40) {
        warnings.push(`${filePath} has ${count} ${subreddit} records; target is about 33.`);
      }
    }
  }

  if (expectedLabel === 'ai' && records.length === EXPECTED_COUNTS.ai && adversarialCount !== 20) {
    errors.push(
      `${filePath} must contain exactly 20 adversarial AI records; found ${adversarialCount}.`,
    );
  }
}

function validateRecord(record, expectedLabel, line) {
  if (typeof record !== 'object' || record === null || Array.isArray(record)) {
    errors.push(`${line} must be an object.`);
    return;
  }

  const expectedPrefix = expectedLabel === 'human' ? 'h_' : 'a_';
  if (typeof record.id !== 'string' || !new RegExp(`^${expectedPrefix}\\d{3}$`).test(record.id)) {
    errors.push(`${line} id must match ${expectedPrefix}###.`);
  }

  if (record.label !== expectedLabel) {
    errors.push(`${line} label must be ${expectedLabel}.`);
  }

  if (!SUBREDDITS.has(record.subreddit)) {
    errors.push(`${line} subreddit must be one of ${[...SUBREDDITS].join(', ')}.`);
  }

  if (!KINDS.has(record.kind)) {
    errors.push(`${line} kind must be post or comment.`);
  }

  if (typeof record.body !== 'string' || record.body.trim().length === 0) {
    errors.push(`${line} body must be a non-empty string.`);
  }

  const actualBucket = bucketForLength(charLength(record));
  if (!LENGTH_BUCKETS.has(record.lengthBucket)) {
    errors.push(`${line} lengthBucket must be short, medium, or long.`);
  } else if (record.lengthBucket !== actualBucket) {
    errors.push(
      `${line} lengthBucket is ${record.lengthBucket}, but body length ${charLength(record)} maps to ${actualBucket}.`,
    );
  }

  if (!LABELS.has(record.label)) {
    errors.push(`${line} label must be human or ai.`);
  }

  if (expectedLabel === 'human') {
    if (!Number.isInteger(record.year) || record.year > 2022) {
      errors.push(`${line} human year must be an integer no later than 2022.`);
    }

    if (
      typeof record.sourceUrl !== 'string' ||
      !record.sourceUrl.startsWith('https://www.reddit.com/r/')
    ) {
      errors.push(`${line} human sourceUrl must be a Reddit permalink.`);
    }
  }

  if (expectedLabel === 'ai') {
    if (typeof record.generator !== 'string' || record.generator.trim().length === 0) {
      errors.push(`${line} AI record must include generator.`);
    }

    if (typeof record.adversarial !== 'boolean') {
      errors.push(`${line} AI record must include adversarial boolean.`);
    }

    if (typeof record.sourcePromptId !== 'string' || !/^p_\d{3}$/.test(record.sourcePromptId)) {
      errors.push(`${line} AI record must include sourcePromptId p_###.`);
    }

    if (/\b(as an ai|language model|chatgpt|claude|gemini)\b/i.test(record.body ?? '')) {
      errors.push(`${line} AI body leaks model identity or refusal language.`);
    }
  }
}

function validateIds(records) {
  const seen = new Set();
  for (const record of records) {
    if (typeof record.id !== 'string') {
      continue;
    }

    if (seen.has(record.id)) {
      errors.push(`Duplicate id: ${record.id}.`);
    }

    seen.add(record.id);
  }
}

function validateLengthBalance(humanRecords, aiRecords) {
  if (humanRecords.length !== EXPECTED_COUNTS.human || aiRecords.length !== EXPECTED_COUNTS.ai) {
    return;
  }

  const humanMean = mean(humanRecords.map(charLength));
  const aiMean = mean(aiRecords.map(charLength));
  const delta = Math.abs(humanMean - aiMean) / Math.max(humanMean, aiMean);

  if (delta > 0.1) {
    errors.push(`Mean length imbalance is ${(delta * 100).toFixed(1)}%; must be within 10%.`);
  }
}

function printSummary(label, records) {
  const lengths = records.map(charLength);
  const buckets = countBy(records, (record) => record.lengthBucket);
  const kinds = countBy(records, (record) => record.kind);
  const subreddits = countBy(records, (record) => record.subreddit);

  console.log(`\n${label}: ${records.length} records`);
  console.log(`  mean chars: ${mean(lengths).toFixed(1)}`);
  console.log(`  median chars: ${median(lengths).toFixed(1)}`);
  console.log(`  buckets: ${JSON.stringify(buckets)}`);
  console.log(`  kinds: ${JSON.stringify(kinds)}`);
  console.log(`  subreddits: ${JSON.stringify(subreddits)}`);
}

function countBy(records, fn) {
  return records.reduce((counts, record) => {
    const key = fn(record);
    counts[key] = (counts[key] ?? 0) + 1;
    return counts;
  }, {});
}
