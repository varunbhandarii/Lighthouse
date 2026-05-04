import path from 'node:path';

import { HUMAN_CANDIDATES_PATH, HUMAN_PATH, readJsonl, writeJsonl } from './shared.mjs';
import { printRecordSummary, selectHumanRecords } from './human-selection.mjs';

const options = parseArgs(process.argv.slice(2));

if (options.help) {
  printHelp();
  process.exit(0);
}

const inputPath = path.resolve(options.in);
const outputPath = path.resolve(options.out);
const candidates = readJsonl(inputPath);
const matchRecords = options.match ? readJsonl(path.resolve(options.match)) : [];
const records = selectHumanRecords(candidates, options.count, matchRecords);

if (records.length !== options.count) {
  throw new Error(
    `Selected ${records.length} records from ${inputPath}; expected ${options.count}.`,
  );
}

writeJsonl(outputPath, records);
printRecordSummary('selected', records);
console.log(`\nWrote ${records.length} records to ${outputPath}`);

function parseArgs(args) {
  const parsed = {
    count: 100,
    help: false,
    in: HUMAN_CANDIDATES_PATH,
    match: '',
    out: HUMAN_PATH,
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    const value = args[index + 1];

    switch (arg) {
      case '--count':
        parsed.count = Number(value);
        index += 1;
        break;
      case '--help':
        parsed.help = true;
        break;
      case '--in':
        parsed.in = value;
        index += 1;
        break;
      case '--match':
        parsed.match = value;
        index += 1;
        break;
      case '--out':
        parsed.out = value;
        index += 1;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return parsed;
}

function printHelp() {
  console.log(`
Select the final human benchmark records from fetched candidates.

Examples:
  npm.cmd run benchmark:select-human
  npm.cmd run benchmark:select-human -- --match test/fixtures/ai.jsonl
  npm.cmd run benchmark:select-human -- --in test/fixtures/human.candidates.jsonl --out test/fixtures/human.jsonl
`);
}
