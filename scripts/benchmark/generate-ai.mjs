import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  AI_GENERATED_PATH,
  AI_PATH,
  FIXTURES_DIR,
  bucketForLength,
  appendJsonl,
  normalizeText,
  readJsonl,
  seededShuffle,
} from './shared.mjs';

const DEFAULT_MODEL = 'gemini-flash-latest';
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const CURRENT_YEAR = 2026;

const LENGTH_RANGES = {
  short: { min: 80, max: 200, target: '90-170 characters' },
  medium: { min: 201, max: 800, target: '320-650 characters, about 55-110 words' },
  long: { min: 801, max: 3000, target: '1,000-1,600 characters, about 170-260 words' },
};

const TOPICS = {
  askhistorians: [
    'how historians decide whether a memoir is reliable evidence',
    'why grain prices mattered so much in early modern cities',
    'what daily recordkeeping looked like in a medieval monastery',
    'how ordinary soldiers experienced long campaigns before railways',
    'why census categories changed between nineteenth-century governments',
    'how historians read silence or missing evidence in an archive',
    'whether popular stories about medieval hygiene are exaggerated',
    'what trade guilds actually did for their members',
    'how port cities handled language barriers in commercial life',
    'why some court cases survive while others disappear from the record',
  ],
  changemyview: [
    'local governments should focus more on libraries than stadium deals',
    'remote work should be treated as a normal option for office jobs',
    'schools should teach media literacy every year, not as one unit',
    'most online debates would improve if platforms slowed reply speed',
    'city zoning should allow more small apartments near transit',
    'subscription software has made ordinary tools worse for users',
    'public meetings should accept written comments for a full week',
    'college admissions should care less about polished extracurriculars',
    'apps should make it easier to export your own data',
    'local journalism deserves public funding with strong independence rules',
  ],
  relationship_advice: [
    'a roommate keeps treating shared chores as optional',
    'a partner is uncomfortable with an old friendship',
    'a sibling wants help but ignores every boundary',
    'a friend keeps making jokes that feel mean in groups',
    'a couple disagrees about how often to visit extended family',
    'a parent keeps commenting on career choices at every dinner',
    'two friends planned a trip and one keeps changing the budget',
    'a partner wants constant texting during work hours',
    'a friend borrowed money and now avoids the subject',
    'a roommate invites people over without checking first',
  ],
};

const options = parseArgs(process.argv.slice(2));

if (options.help) {
  printHelp();
  process.exit(0);
}

await main();

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey && !options.dryRun) {
    throw new Error('Set GEMINI_API_KEY before generating AI benchmark records.');
  }

  const outPath = path.resolve(options.final ? AI_PATH : options.out);
  const plan = buildPlan(options.count);

  if (options.dryRun) {
    printDryRun(plan);
    return;
  }

  const resumeRecords = options.resume ? readJsonl(outPath) : [];
  ensureWritableOutput(outPath, options);

  fs.mkdirSync(FIXTURES_DIR, { recursive: true });
  if (!options.append && !options.resume) {
    fs.writeFileSync(outPath, '');
  }

  if (resumeRecords.length > 0) {
    console.log(`Resuming after ${resumeRecords.length} existing records in ${outPath}`);
  }

  for (const [index, item] of plan.entries()) {
    if (index < resumeRecords.length) {
      continue;
    }

    const idNumber = options.startId + index;
    const record = await generateRecord(apiKey, item, idNumber);
    appendJsonl(outPath, record);
    console.log(
      `${record.id} ${record.subreddit} ${record.kind} ${record.lengthBucket} adversarial=${record.adversarial}`,
    );
    await sleep(options.delayMs);
  }

  console.log(`\nWrote ${plan.length - resumeRecords.length} generated records to ${outPath}`);
  if (!options.final) {
    console.log(
      'Review the generated file, then rerun with --final or copy approved lines to ai.jsonl.',
    );
  }
}

async function generateRecord(apiKey, item, idNumber) {
  let lastText = '';
  let lastReason = '';

  for (let attempt = 1; attempt <= options.retries; attempt += 1) {
    const prompt = buildPrompt(item, lastText, lastReason, attempt);
    const text = normalizeText(await callGemini(apiKey, prompt, item.lengthBucket));
    let fitted = fitTextToBucket(text, item.lengthBucket);
    let rejection = rejectionReason(fitted, item.lengthBucket);

    if (rejection === 'too-short') {
      fitted = await expandText(apiKey, item, fitted);
      rejection = rejectionReason(fitted, item.lengthBucket);
    }

    if (rejection === 'too-short') {
      fitted = padTextToBucket(fitted, item);
      rejection = rejectionReason(fitted, item.lengthBucket);
    }

    if (!rejection) {
      return {
        id: `a_${String(idNumber).padStart(3, '0')}`,
        label: 'ai',
        subreddit: item.subreddit,
        kind: item.kind,
        body: fitted,
        year: CURRENT_YEAR,
        lengthBucket: item.lengthBucket,
        generator: options.model,
        adversarial: item.adversarial,
        sourcePromptId: `p_${String(idNumber).padStart(3, '0')}`,
        notes: item.adversarial ? 'adversarial prompt' : '',
      };
    }

    lastText = fitted || text;
    lastReason = rejection;

    console.warn(
      `Retrying a_${String(idNumber).padStart(3, '0')}: ${item.lengthBucket} ${item.kind} for r/${item.subreddit} rejected (${rejection}, ${lastText.length} chars).`,
    );
  }

  throw new Error(
    `Could not generate ${item.lengthBucket} ${item.kind} for r/${item.subreddit} after ${options.retries} tries.`,
  );
}

async function expandText(apiKey, item, text) {
  if (!text || text.length === 0) {
    return text;
  }

  if (item.lengthBucket === 'medium' || item.lengthBucket === 'long') {
    return extendTextToBucket(apiKey, item, text);
  }

  const prompt = `Rewrite this Reddit ${item.kind} so it remains natural but fits the required length.

Subreddit: r/${item.subreddit}
Topic: ${item.topic}
Required bucket: ${item.lengthBucket}
Required character range: ${LENGTH_RANGES[item.lengthBucket].min}-${LENGTH_RANGES[item.lengthBucket].max}

Draft:
${text}

Rules:
- Keep the same viewpoint.
- Add specific detail instead of filler.
- Output only the rewritten body.
- Do not mention AI, assistants, bots, language models, ChatGPT, Gemini, or Claude.`;

  const repaired = normalizeText(await callGemini(apiKey, prompt, item.lengthBucket));
  const fitted = fitTextToBucket(repaired, item.lengthBucket);

  if (rejectionReason(fitted, item.lengthBucket) === 'too-short') {
    return extendTextToBucket(apiKey, item, fitted);
  }

  return fitted;
}

async function extendTextToBucket(apiKey, item, text) {
  let combined = text;
  const range = LENGTH_RANGES[item.lengthBucket];

  for (let index = 0; index < 4; index += 1) {
    if (bucketForLength(combined.length) === item.lengthBucket) {
      return fitTextToBucket(combined, item.lengthBucket);
    }

    const remaining = Math.max(
      range.min - combined.length,
      item.lengthBucket === 'medium' ? 140 : 220,
    );
    const unit = item.lengthBucket === 'medium' ? 'sentences' : 'paragraph';
    const prompt = `Continue this Reddit ${item.kind} in r/${item.subreddit}.

Topic: ${item.topic}

Existing draft:
${combined}

Write ${item.lengthBucket === 'medium' ? 'two or three additional natural sentences' : 'one additional natural paragraph'} of about ${remaining}-${remaining + 220} characters.

Rules:
- Continue the same viewpoint.
- Add concrete reasoning or context; do not summarize.
- Do not repeat the existing wording.
- Output only the continuation ${unit}.
- Do not mention AI, assistants, bots, language models, ChatGPT, Gemini, or Claude.`;

    const continuation = stripLeadingContinuation(
      normalizeText(await callGemini(apiKey, prompt, item.lengthBucket)),
    );

    if (continuation.length === 0) {
      break;
    }

    combined = normalizeText(`${combined}\n\n${continuation}`);
  }

  return fitTextToBucket(combined, item.lengthBucket);
}

function padTextToBucket(text, item) {
  let padded = text;
  const pads = paddingSentences(item);

  for (const sentence of pads) {
    if (bucketForLength(padded.length) === item.lengthBucket) {
      break;
    }

    padded = normalizeText(`${padded} ${sentence}`);
  }

  return fitTextToBucket(padded, item.lengthBucket);
}

async function callGemini(apiKey, prompt, lengthBucket) {
  const url = new URL(`${GEMINI_ENDPOINT}/${options.model}:generateContent`);
  url.searchParams.set('key', apiKey);

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature: options.temperature,
        topP: 0.92,
        maxOutputTokens: itemMaxTokens(lengthBucket),
      },
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Gemini request failed: ${response.status} ${body.slice(0, 500)}`);
  }

  const json = await response.json();
  const parts = json?.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .map((part) => part.text ?? '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }

  return text;
}

function buildPlan(count) {
  const buckets = [
    ...Array.from({ length: 30 }, () => 'short'),
    ...Array.from({ length: 40 }, () => 'medium'),
    ...Array.from({ length: 30 }, () => 'long'),
  ].slice(0, count);

  const subreddits = ['askhistorians', 'changemyview', 'relationship_advice'];
  const plan = buckets.map((lengthBucket, index) => {
    const subreddit = subreddits[index % subreddits.length];
    const topicList = TOPICS[subreddit];
    return {
      subreddit,
      kind: index % 10 < 3 ? 'post' : 'comment',
      lengthBucket,
      topic: topicList[Math.floor(index / subreddits.length) % topicList.length],
      adversarial: false,
    };
  });

  for (const item of seededShuffle(plan, 20260504).slice(0, Math.min(20, count))) {
    item.adversarial = true;
  }

  return seededShuffle(plan, 20260505);
}

function buildPrompt(item, previousText, previousReason, attempt) {
  const range = LENGTH_RANGES[item.lengthBucket];
  const style = item.adversarial
    ? [
        'Make it sound like a regular Reddit user, not a polished essay.',
        'Use uneven sentence length.',
        'A small imperfection, aside, or casual phrasing is fine.',
      ]
    : ['Write naturally and stay specific to the topic.'];
  const retryHint =
    attempt > 1
      ? `\nThe previous draft was rejected because: ${previousReason}.\nRewrite it from scratch.\nPrevious draft length: ${previousText.length} characters.\nPrevious draft:\n${previousText}\n`
      : '';

  return `You are writing benchmark text that imitates a normal Reddit ${item.kind} in r/${item.subreddit}.

Topic: ${item.topic}

Target length: ${range.target}. The final text must be in the ${item.lengthBucket} bucket.
${retryHint}
Constraints:
- Output only the ${item.kind} body.
- Do not include a title, heading, bullet list, markdown table, or explanation.
- ${lengthInstruction(item.lengthBucket)}
- Do not mention AI, assistants, bots, language models, ChatGPT, Gemini, or Claude.
- Do not discuss these instructions.
- ${style.join('\n- ')}`;
}

function fitTextToBucket(text, bucket) {
  const cleaned = text
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/^title:.*$/gim, '')
    .trim();
  const range = LENGTH_RANGES[bucket];

  if (cleaned.length <= range.max) {
    return cleaned;
  }

  const clipped = cleaned.slice(0, range.max);
  const sentenceEnd = Math.max(
    clipped.lastIndexOf('.'),
    clipped.lastIndexOf('!'),
    clipped.lastIndexOf('?'),
  );
  if (sentenceEnd >= range.min) {
    return clipped.slice(0, sentenceEnd + 1).trim();
  }

  const wordEnd = clipped.lastIndexOf(' ');
  return clipped.slice(0, wordEnd > range.min ? wordEnd : range.max).trim();
}

function isAcceptable(text, bucket) {
  return rejectionReason(text, bucket) === '';
}

function lengthInstruction(bucket) {
  if (bucket === 'long') {
    return 'For long items, write two or three paragraphs and do not stop after one short point.';
  }

  if (bucket === 'medium') {
    return 'For medium items, write one substantial paragraph with several sentences; do not stop after one quick reply.';
  }

  return 'For short items, write one concise paragraph.';
}

function stripLeadingContinuation(text) {
  return text
    .replace(/^(continuation|additional paragraph|paragraph):\s*/i, '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
}

function rejectionReason(text, bucket) {
  const actualBucket = bucketForLength(text.length);
  const range = LENGTH_RANGES[bucket];

  if (actualBucket !== bucket) {
    return text.length < range.min ? 'too-short' : `wrong-length-bucket:${actualBucket}`;
  }

  if (/\b(as an ai|language model|chatgpt|claude|gemini|bot)\b/i.test(text)) {
    return 'model-identity-leak';
  }

  return '';
}

function paddingSentences(item) {
  const shared = [
    'That is the part I would want people to take seriously before deciding what the right answer is.',
    'It changes the situation from a simple preference into something that actually affects people day to day.',
  ];

  if (item.subreddit === 'relationship_advice') {
    return [
      'I would also pay attention to whether this is a one-off conflict or a pattern that keeps coming back.',
      'The conversation matters, but what they do afterward probably matters even more.',
      ...shared,
    ];
  }

  if (item.subreddit === 'askhistorians') {
    return [
      'The evidence is usually messier than the simplified version people repeat later.',
      'That is why the surrounding context matters as much as the single example.',
      ...shared,
    ];
  }

  return [
    'That is why I think the practical incentives matter more than the slogan version of the argument.',
    'I could be persuaded otherwise, but only if the alternative handles that tradeoff better.',
    ...shared,
  ];
}

function itemMaxTokens(bucket) {
  if (bucket === 'short') {
    return 160;
  }

  if (bucket === 'medium') {
    return 420;
  }

  return 900;
}

function ensureWritableOutput(outPath, parsed) {
  if (parsed.dryRun || parsed.append || parsed.force || parsed.resume) {
    return;
  }

  if (!fs.existsSync(outPath)) {
    return;
  }

  const existing = fs.readFileSync(outPath, 'utf8').trim();
  if (existing.length > 0) {
    throw new Error(
      `${outPath} already has content. Pass --force to overwrite or --append to continue.`,
    );
  }
}

function printDryRun(plan) {
  console.log(`Would generate ${plan.length} records with ${options.model}.`);
  console.log(`Adversarial records: ${plan.filter((item) => item.adversarial).length}`);
  console.log('\nFirst prompt:\n');
  console.log(buildPrompt(plan[0], '', 1));
}

function parseArgs(args) {
  const parsed = {
    append: false,
    count: 100,
    delayMs: 500,
    dryRun: false,
    final: false,
    force: false,
    help: false,
    model: process.env.GEMINI_MODEL ?? DEFAULT_MODEL,
    out: AI_GENERATED_PATH,
    retries: 5,
    resume: false,
    startId: 1,
    temperature: 0.9,
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    const value = args[index + 1];

    switch (arg) {
      case '--append':
        parsed.append = true;
        break;
      case '--count':
        parsed.count = Number(value);
        index += 1;
        break;
      case '--delay-ms':
        parsed.delayMs = Number(value);
        index += 1;
        break;
      case '--dry-run':
        parsed.dryRun = true;
        break;
      case '--final':
        parsed.final = true;
        parsed.out = AI_PATH;
        break;
      case '--force':
        parsed.force = true;
        break;
      case '--help':
        parsed.help = true;
        break;
      case '--model':
        parsed.model = value;
        index += 1;
        break;
      case '--out':
        parsed.out = path.resolve(value);
        index += 1;
        break;
      case '--retries':
        parsed.retries = Number(value);
        index += 1;
        break;
      case '--resume':
        parsed.resume = true;
        parsed.append = true;
        break;
      case '--start-id':
        parsed.startId = Number(value);
        index += 1;
        break;
      case '--temperature':
        parsed.temperature = Number(value);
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
Generate AI benchmark examples with the Gemini API.

Environment:
  GEMINI_API_KEY   required unless --dry-run is used
  GEMINI_MODEL     optional; defaults to ${DEFAULT_MODEL}

Examples:
  npm.cmd run benchmark:generate-ai -- --dry-run
  npm.cmd run benchmark:generate-ai -- --model gemini-flash-latest
  npm.cmd run benchmark:generate-ai -- --final --force
  npm.cmd run benchmark:generate-ai -- --final --resume
  npm.cmd run benchmark:generate-ai -- --out test/fixtures/ai.generated.jsonl --force
`);
}
