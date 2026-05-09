import fs from 'node:fs';
import path from 'node:path';

import { score } from '../src/server/detection/pipeline';
import { getBreakerState } from '../src/server/detection/stage2/breaker';
import { buildCacheEntry, contentHash, getCached } from '../src/server/detection/stage2/cache';
import { PROMPT_VERSION } from '../src/server/detection/stage2/prompts';
import { GEMINI_MODEL } from '../src/server/detection/stage2/providers/gemini';
import { GROQ_MODEL } from '../src/server/detection/stage2/providers/groq';
import { todayUtc } from '../src/server/detection/stage2/budget';
import { keys } from '../src/server/storage/keys';
import type {
  LLMProvider,
  LLMRequest,
  LLMResponse,
} from '../src/server/detection/stage2/providers';

const SUBREDDIT = 'LighthouseLab';
const REPORT_PATH = path.resolve('test/reports/fault-injection-drill.md');
const DRILL_DAY = new Date('2026-05-06T12:00:00.000Z');
const NEXT_DAY = new Date('2026-05-07T00:00:00.000Z');
const BREAKER_COOLDOWN_MS = 1_000;

interface DrillResult {
  name: string;
  checks: string[];
  details: Record<string, string | number | boolean>;
}

async function main(): Promise<void> {
  const results = [
    await providerOutageDrill(),
    await budgetExhaustionDrill(),
    await badJsonDrill(),
    await cachePoisoningDrill(),
  ];

  const report = renderReport(results);
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, report);

  console.log(report);
  console.log(`\nWrote ${REPORT_PATH}`);
}

async function providerOutageDrill(): Promise<DrillResult> {
  const redis = createRedis();
  let geminiAttempts = 0;
  let groqAttempts = 0;
  const geminiDown = fakeProvider('gemini', GEMINI_MODEL, 0.0002, async () => {
    geminiAttempts += 1;
    throw new Error('simulated Gemini outage');
  });
  const groqFallback = fakeProvider('groq', GROQ_MODEL, 0.0002, async () => {
    groqAttempts += 1;
    return stage2Response(0.82, GROQ_MODEL);
  });

  const fallbackVerdicts = [];
  for (let i = 0; i < 9; i += 1) {
    fallbackVerdicts.push(
      await score(body(`provider outage ${i}`), {
        redis,
        settings: settingsSource({ dailyBudgetUsd: 1 }),
        subredditName: SUBREDDIT,
        kind: 'post',
        primaryProvider: geminiDown,
        fallbackProvider: groqFallback,
        breakerOptions: {
          failureThreshold: 8,
          cooldownMs: BREAKER_COOLDOWN_MS,
          nowMs: 0,
        },
        now: DRILL_DAY,
      }),
    );
  }

  const openState = await getBreakerState(redis, 'gemini', {
    cooldownMs: BREAKER_COOLDOWN_MS,
    nowMs: 10,
  });
  assert(openState.state === 'OPEN', 'Gemini breaker did not open');
  assert(openState.failures === 8, 'Gemini breaker did not record 8 failures');
  assert(geminiAttempts === 8, 'Gemini calls were not short-circuited after opening');
  assert(groqAttempts === 9, 'Groq fallback did not receive every outage call');
  assert(
    fallbackVerdicts.every(
      (verdict) => verdict.stage === 'STAGE_1_2' && verdict.model === GROQ_MODEL,
    ),
    'Fallback verdicts did not persist as Stage 1+2 Groq results',
  );

  let recoveredGeminiAttempts = 0;
  const geminiRecovered = fakeProvider('gemini', GEMINI_MODEL, 0.0002, async () => {
    recoveredGeminiAttempts += 1;
    return stage2Response(0.18, GEMINI_MODEL, 'HUMAN');
  });
  const recovered = await score(body('provider recovery'), {
    redis,
    settings: settingsSource({ dailyBudgetUsd: 1 }),
    subredditName: SUBREDDIT,
    kind: 'comment',
    primaryProvider: geminiRecovered,
    fallbackProvider: groqFallback,
    breakerOptions: {
      failureThreshold: 8,
      cooldownMs: BREAKER_COOLDOWN_MS,
      nowMs: 2_000,
    },
    now: DRILL_DAY,
  });
  const recoveredState = await getBreakerState(redis, 'gemini', {
    cooldownMs: BREAKER_COOLDOWN_MS,
    nowMs: 2_001,
  });
  assert(recovered.stage === 'STAGE_1_2', 'Recovered Gemini call did not score through Stage 2');
  assert(recovered.model === GEMINI_MODEL, 'Recovered call did not return to Gemini');
  assert(recoveredGeminiAttempts === 1, 'Half-open recovery did not call Gemini once');
  assert(recoveredState.state === 'CLOSED', 'Gemini breaker did not close after recovery');

  return {
    name: 'Provider outage',
    checks: [
      'Gemini breaker opens after 8 failures',
      'Ninth call short-circuits Gemini and uses Groq',
      `Fallback verdicts are persisted with model=${GROQ_MODEL}`,
      'Breaker closes after a successful half-open Gemini call',
    ],
    details: {
      geminiAttempts,
      groqAttempts,
      fallbackVerdicts: fallbackVerdicts.length,
      breakerAfterFailures: `${openState.state}/${openState.failures}`,
      recoveryModel: recovered.model ?? '',
      breakerAfterRecovery: `${recoveredState.state}/${recoveredState.failures}`,
    },
  };
}

async function budgetExhaustionDrill(): Promise<DrillResult> {
  const redis = createRedis();
  let calls = 0;
  const provider = fakeProvider('gemini', GEMINI_MODEL, 0.006, async () => {
    calls += 1;
    return stage2Response(0.78, GEMINI_MODEL, 'LIKELY_AI', 0.006);
  });

  const verdicts = [];
  for (let i = 0; i < 5; i += 1) {
    verdicts.push(
      await score(body(`budget exhaustion ${i}`), {
        redis,
        settings: settingsSource({ dailyBudgetUsd: 0.01 }),
        subredditName: SUBREDDIT,
        kind: 'post',
        primaryProvider: provider,
        now: DRILL_DAY,
      }),
    );
  }

  const successes = verdicts.filter((verdict) => verdict.stage === 'STAGE_1_2').length;
  const exhausted = verdicts.filter((verdict) => verdict.stage === 'BUDGET_EXHAUSTED').length;
  assert(successes >= 1 && successes <= 2, 'Budget drill did not allow the first one or two calls');
  assert(exhausted >= 3, 'Budget drill did not exhaust the remaining calls');
  assert(calls === successes, 'Provider was called after budget exhaustion');

  const resumed = await score(body('budget next day'), {
    redis,
    settings: settingsSource({ dailyBudgetUsd: 0.01 }),
    subredditName: SUBREDDIT,
    kind: 'comment',
    primaryProvider: provider,
    now: NEXT_DAY,
  });
  assert(resumed.stage === 'STAGE_1_2', 'Budget did not resume on the next UTC day');

  return {
    name: 'Budget exhaustion',
    checks: [
      'Tiny daily budget allows an initial Stage 2 call',
      'Later gray-zone items are tagged BUDGET_EXHAUSTED',
      'Provider is not called after the budget guard trips',
      'A new UTC day resumes Stage 2 calls',
    ],
    details: {
      successes,
      exhausted,
      providerCalls: calls,
      dayOneBudgetMicrocents: redis.counters.get(keys.budget(SUBREDDIT, todayUtc(DRILL_DAY))) ?? 0,
      nextDayStage: resumed.stage,
    },
  };
}

async function badJsonDrill(): Promise<DrillResult> {
  const redis = createRedis();
  const prompts: string[] = [];
  const provider = fakeProvider('gemini', GEMINI_MODEL, 0.0002, async (req) => {
    prompts.push(req.prompt);
    return {
      ...stage2Response(0.5, GEMINI_MODEL),
      text: '{not valid json',
    };
  });

  const verdict = await score(body('bad json'), {
    redis,
    settings: settingsSource({ dailyBudgetUsd: 1 }),
    subredditName: SUBREDDIT,
    kind: 'post',
    primaryProvider: provider,
    now: DRILL_DAY,
  });

  const parseFailureKey = keys.stage2Metric(SUBREDDIT, todayUtc(DRILL_DAY), 'parse_failure');
  const parseFailures = redis.counters.get(parseFailureKey) ?? 0;
  assert(prompts.length === 2, 'Bad JSON drill did not retry exactly once');
  assert(
    prompts[1]?.includes('Reply with valid JSON only. No prose, no Markdown.'),
    'Retry prompt did not include the JSON-only directive suffix',
  );
  assert(verdict.stage === 'STAGE_2_DEGRADED', 'Second parse failure did not degrade verdict');
  assert(parseFailures === 2, 'Parse-failure counter did not increment for both parse failures');

  return {
    name: 'Bad JSON response',
    checks: [
      'Malformed provider response retries exactly once',
      'Retry prompt includes the JSON-only directive suffix',
      'Second failure returns STAGE_2_DEGRADED',
      'Parse-failure counter increments',
    ],
    details: {
      providerCalls: prompts.length,
      retryHasDirective: prompts[1]?.includes('valid JSON only') ?? false,
      finalStage: verdict.stage,
      parseFailures,
    },
  };
}

async function cachePoisoningDrill(): Promise<DrillResult> {
  const redis = createRedis();
  const text = body('poisoned cache');
  const cacheKey = keys.cache(contentHash(text));
  redis.values.set(cacheKey, '{"not":"a valid cache entry"}');

  const poisonedRead = await getCached(redis, text, {
    promptVersion: PROMPT_VERSION,
    model: GEMINI_MODEL,
    subredditName: SUBREDDIT,
    now: DRILL_DAY,
  });
  assert(poisonedRead === null, 'Poisoned cache read did not return null');

  let providerCalls = 0;
  const provider = fakeProvider('gemini', GEMINI_MODEL, 0.0002, async () => {
    providerCalls += 1;
    return stage2Response(0.82, GEMINI_MODEL);
  });
  const verdict = await score(text, {
    redis,
    settings: settingsSource({ dailyBudgetUsd: 1 }),
    subredditName: SUBREDDIT,
    kind: 'post',
    primaryProvider: provider,
    now: DRILL_DAY,
  });
  assert(verdict.stage === 'STAGE_1_2', 'Poisoned cache did not repopulate after a miss');
  assert(providerCalls === 1, 'Provider was not called exactly once to repopulate cache');

  const healedRead = await getCached(redis, text, {
    promptVersion: PROMPT_VERSION,
    model: GEMINI_MODEL,
    subredditName: SUBREDDIT,
    now: DRILL_DAY,
  });
  assert(healedRead !== null, 'Repopulated cache entry did not parse');

  return {
    name: 'Cache poisoning attempt',
    checks: [
      'Malformed cache value returns null',
      'Cache miss does not throw',
      'Next Stage 2 read repopulates the cache',
      'Repopulated entry parses on the next read',
    ],
    details: {
      poisonedRead: poisonedRead === null ? 'null' : 'hit',
      providerCalls,
      finalStage: verdict.stage,
      healedRead: healedRead === null ? 'null' : 'hit',
    },
  };
}

function renderReport(results: DrillResult[]): string {
  const lines = [
    '# Fault Injection Drill',
    '',
    `subreddit=${SUBREDDIT}`,
    `date=${DRILL_DAY.toISOString()}`,
    '',
    '## Summary',
    '',
    '| Drill | Result | Key Checks |',
    '| --- | --- | --- |',
    ...results.map((result) => `| ${result.name} | PASS | ${result.checks.join('<br>')} |`),
    '',
    '## Details',
    '',
  ];

  for (const result of results) {
    lines.push(`### ${result.name}`, '', '| Field | Value |', '| --- | --- |');
    for (const [field, value] of Object.entries(result.details)) {
      lines.push(`| ${field} | ${String(value)} |`);
    }
    lines.push('');
  }

  return `${lines.join('\n')}\n`;
}

function settingsSource(overrides: Record<string, unknown> = {}): {
  get<T = string | number | boolean | string[] | undefined>(name: string): Promise<T | undefined>;
} {
  const values = {
    enableStage2: true,
    geminiApiKey: 'gemini-key',
    groqApiKey: 'groq-key',
    minBodyLength: 1,
    stage2ThresholdLow: 0,
    stage2ThresholdHigh: 1,
    fusionWeightLlm: 0.8,
    shareSubredditWithLlm: true,
    ...overrides,
  };

  return {
    async get<T = string | number | boolean | string[] | undefined>(name: string) {
      return values[name as keyof typeof values] as T | undefined;
    },
  };
}

function fakeProvider(
  id: string,
  model: string,
  estimatedCostUsd: number,
  call: (req: LLMRequest, apiKey: string) => Promise<LLMResponse>,
): LLMProvider {
  return {
    id,
    model,
    call,
    estimateCostUsd() {
      return estimatedCostUsd;
    },
  };
}

function stage2Response(
  pAi: number,
  model: string,
  verdictLabel: 'HUMAN' | 'LIKELY_HUMAN' | 'UNCERTAIN' | 'LIKELY_AI' | 'AI' = 'LIKELY_AI',
  costUsd = 0.0001,
): LLMResponse {
  return {
    text: JSON.stringify({
      p_ai: pAi,
      verdict_label: verdictLabel,
      evidence: ['synthetic drill evidence'],
    }),
    promptTokens: 100,
    completionTokens: 30,
    costUsd,
    latencyMs: 25,
    model,
  };
}

function body(label: string): string {
  return [
    `Drill item: ${label}.`,
    'Moderators are comparing a long community post with a careful but generic tone.',
    'The text is intentionally long enough to pass length gates and bland enough to enter routing.',
    'It repeats the same measured framing so the local scoring path has stable gray-zone input.',
  ].join(' ');
}

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function createRedis(): {
  values: Map<string, string>;
  counters: Map<string, number>;
  expires: Map<string, number>;
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  expire(key: string, seconds: number): Promise<void>;
  incrBy(key: string, increment: number): Promise<number>;
} {
  const values = new Map<string, string>();
  const counters = new Map<string, number>();
  const expires = new Map<string, number>();

  return {
    values,
    counters,
    expires,
    async get(key: string) {
      return values.get(key) ?? counterString(counters, key);
    },
    async set(key: string, value: string) {
      values.set(key, value);
    },
    async expire(key: string, seconds: number) {
      expires.set(key, seconds);
    },
    async incrBy(key: string, increment: number) {
      const next = (counters.get(key) ?? 0) + increment;
      counters.set(key, next);
      return next;
    },
  };
}

function counterString(counters: Map<string, number>, key: string): string | undefined {
  const value = counters.get(key);
  return value === undefined ? undefined : String(value);
}

await main();
