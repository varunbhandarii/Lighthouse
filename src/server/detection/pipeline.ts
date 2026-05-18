import { scoreText } from './stage1/combiner';
import type { Stage1Verdict } from './stage1/combiner';
import type { FeatureContext } from './stage1/features';
import type { FeatureOutput } from './stage1/features';
import { loadStage1Weights } from './stage1/weights';
import { buildCacheEntry, getCached, setCached } from './stage2/cache';
import { estimateStage2CostUsd } from './stage2/cost/estimate';
import { callWithFailover } from './stage2/failover';
import { fuseProbabilities } from './stage2/fusion';
import { buildPrompt, PROMPT_VERSION } from './stage2/prompts';
import { decide } from './stage2/router';
import { STAGE2_RESPONSE_JSON_SCHEMA, parseStage2ResponseText } from './stage2/schemas';
import { settleBudget, todayUtc, tryReserveBudget } from './stage2/budget';
import { DEFAULT_DETECTION_SETTINGS } from '../settings/defaults';
import { providerForSetting } from '../settings';
import { keys } from '../storage/keys';
import { appendAudit } from '../storage/audit';
import type { BreakerOptions } from './stage2/breaker';
import type { FusionMode } from '../settings/defaults';
import type { LLMProvider, LLMRequest, LLMResponse } from './stage2/providers';
import type { RoutingReason } from './stage2/router';
import type { FeatureScoreRecord } from '../storage/verdicts';

const MAX_SCORE_CHARS = 8_000;
const STAGE2_MAX_TOKENS = 512;
const STAGE2_TIMEOUT_MS = 8_000;
const RETRY_SUFFIX = 'Reply with valid JSON only. No prose, no Markdown.';
const METRIC_TTL_SECONDS = 36 * 60 * 60;

export type DetectionStage =
  | 'STAGE_1'
  | 'STAGE_1_2'
  | 'STAGE_1_2_CACHED'
  | 'STAGE_2_DEGRADED'
  | 'SKIPPED_TOO_SHORT'
  | 'BUDGET_EXHAUSTED';

interface PipelineRedis {
  get(key: string): Promise<string | null | undefined>;
  set?(key: string, value: string): Promise<unknown>;
  expire?(key: string, seconds: number): Promise<unknown>;
  incrBy?(key: string, increment: number): Promise<number>;
  zCard?(key: string): Promise<number>;
  zRemRangeByRank?(key: string, start: number, stop: number): Promise<unknown>;
}

interface Stage2Redis extends PipelineRedis {
  set(key: string, value: string): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
  incrBy(key: string, increment: number): Promise<number>;
}

interface AuditCapableRedis extends Stage2Redis {
  zAdd(key: string, member: { member: string; score: number }): Promise<unknown>;
  zCard(key: string): Promise<number>;
  zRemRangeByRank(key: string, start: number, stop: number): Promise<unknown>;
}

interface PipelineSettingsSource {
  get?<T = string | number | boolean | string[] | undefined>(
    name: string,
  ): Promise<T | undefined>;
  getAll?<T extends Record<string, unknown> = Record<string, unknown>>(): Promise<T>;
}

export interface DetectionPipelineContext extends FeatureContext {
  redis?: PipelineRedis;
  settings?: PipelineSettingsSource;
  subredditName?: string;
  primaryProvider?: LLMProvider;
  fallbackProvider?: LLMProvider;
  breakerOptions?: BreakerOptions;
  now?: Date;
}

export interface DetectionVerdict {
  pAi: number;
  pStage1: number;
  pStage2?: number;
  stage: DetectionStage;
  routingReason: RoutingReason;
  evidence: string[];
  weightsVersion: string;
  promptVersion?: string;
  model?: string;
  costUsd?: number;
  ts: number;
  features: Stage1Verdict['features'];
  featureScores: FeatureScoreRecord[];
}

interface PipelineSettings {
  enableStage2: boolean;
  stage2ThresholdLow: number;
  stage2ThresholdHigh: number;
  minBodyLength: number;
  dailyBudgetUsd: number;
  fusionWeightLlm: number;
  fusionMode: FusionMode;
  shareSubredditWithLlm: boolean;
  llmProvider: string;
  llmApiKey?: string;
  geminiApiKey?: string;
  groqApiKey?: string;
  testKey?: string;
}

interface Stage2Success {
  kind: 'success';
  parsed: ReturnType<typeof parseStage2ResponseText>;
  response: LLMResponse;
  providerId: string;
  costUsd: number;
  parseRetries: number;
}

interface Stage2Unavailable {
  kind: 'degraded' | 'budget_exhausted';
  costUsd: number;
  errors: string[];
}

export async function score(
  text: string,
  ctx: DetectionPipelineContext = {},
): Promise<DetectionVerdict> {
  const weights = await loadStage1Weights(ctx.redis, ctx.subredditName);
  const stage1 = scoreText(text.slice(0, MAX_SCORE_CHARS), weights, ctx);
  const settings = await resolvePipelineSettings(ctx.settings);
  const tooShort = text.trim().length < settings.minBodyLength;
  const routing = decide(
    stage1.pAi,
    {
      lo: settings.stage2ThresholdLow,
      hi: settings.stage2ThresholdHigh,
    },
    {
      stage2Enabled: settings.enableStage2,
      budgetOk: true,
      tooShort,
    },
  );
  const baseVerdict = {
    pStage1: stage1.pAi,
    routingReason: routing.reason,
    weightsVersion: stage1.weightsVersion,
    features: stage1.features,
    featureScores: summarizeFeatureScores(stage1.features, weights.weights),
    ts: Date.now(),
  };

  if (tooShort) {
    return {
      ...baseVerdict,
      pAi: stage1.pAi,
      stage: 'SKIPPED_TOO_SHORT',
      evidence: extractEvidence(stage1),
    };
  }

  const stage2Redis = ctx.redis && hasStage2Redis(ctx.redis) ? ctx.redis : undefined;

  if (!routing.runStage2 || !stage2Redis || !ctx.subredditName) {
    return {
      ...baseVerdict,
      pAi: stage1.pAi,
      stage: 'STAGE_1',
      evidence: extractEvidence(stage1),
    };
  }

  const providers = resolveProviders(ctx, settings);
  if (!providers.primary) {
    return {
      ...baseVerdict,
      pAi: stage1.pAi,
      stage: 'STAGE_2_DEGRADED',
      routingReason: 'LLM_KEY_MISSING',
      evidence: extractEvidence(stage1),
      promptVersion: PROMPT_VERSION,
      costUsd: 0,
    };
  }

  const modelForCache = providerModel(providers.primary.provider);
  const cached = await getCached(stage2Redis, text, {
    promptVersion: PROMPT_VERSION,
    model: modelForCache,
    subredditName: ctx.subredditName,
    now: ctx.now,
  });

  if (cached) {
    return {
      ...baseVerdict,
      pAi: fuseProbabilities(stage1.pAi, cached.v.p_ai, {
        weightLlm: settings.fusionWeightLlm,
        mode: settings.fusionMode,
      }),
      pStage2: cached.v.p_ai,
      stage: 'STAGE_1_2_CACHED',
      evidence: cached.v.evidence,
      promptVersion: cached.promptVersion,
      model: cached.model,
      costUsd: 0,
    };
  }

  const stage2 = await runStage2(stage2Redis, text, ctx.subredditName, settings, providers, {
    kind: ctx.kind,
    subredditName: ctx.subredditName,
    breakerOptions: withAuditBreakerOptions(stage2Redis, ctx.subredditName, ctx.breakerOptions),
    now: ctx.now,
  });

  if (stage2.kind !== 'success') {
    if (stage2.kind === 'budget_exhausted') {
      return {
        ...baseVerdict,
        pAi: stage1.pAi,
        stage: 'BUDGET_EXHAUSTED',
        routingReason: 'BUDGET_EXHAUSTED',
        evidence: extractEvidence(stage1),
        promptVersion: PROMPT_VERSION,
        costUsd: stage2.costUsd,
      };
    }

    return {
      ...baseVerdict,
      pAi: stage1.pAi,
      stage: 'STAGE_2_DEGRADED',
      routingReason: 'PROVIDER_UNAVAILABLE',
      evidence: extractEvidence(stage1),
      promptVersion: PROMPT_VERSION,
      costUsd: stage2.costUsd,
    };
  }

  await setCached(
    stage2Redis,
    text,
    buildCacheEntry(stage2.parsed, {
      promptVersion: PROMPT_VERSION,
      model: stage2.response.model,
    }),
  );

  return {
    ...baseVerdict,
    pAi: fuseProbabilities(stage1.pAi, stage2.parsed.p_ai, {
      weightLlm: settings.fusionWeightLlm,
      mode: settings.fusionMode,
    }),
    pStage2: stage2.parsed.p_ai,
    stage: 'STAGE_1_2',
    evidence: stage2.parsed.evidence,
    promptVersion: PROMPT_VERSION,
    model: stage2.response.model,
    costUsd: stage2.costUsd,
  };
}

export function extractEvidence(verdict: Stage1Verdict, limit = 8): string[] {
  const directEvidence = Object.entries(verdict.features).flatMap(([id, output]) =>
    (output.evidence ?? []).map((evidence) => `${id}: ${evidence}`),
  );

  if (directEvidence.length > 0) {
    return directEvidence.slice(0, limit);
  }

  return Object.entries(verdict.features)
    .sort(([, left], [, right]) => right.score - left.score)
    .slice(0, Math.min(limit, 4))
    .map(([id, output]) => `${id}: score=${output.score.toFixed(3)} raw=${output.raw.toFixed(3)}`);
}

async function runStage2(
  redis: Stage2Redis,
  text: string,
  subredditName: string,
  settings: PipelineSettings,
  providers: ResolvedProviders,
  options: {
    kind?: 'post' | 'comment';
    subredditName: string;
    breakerOptions?: BreakerOptions;
    now?: Date;
  },
): Promise<Stage2Success | Stage2Unavailable> {
  if (!providers.primary) {
    return { kind: 'degraded', costUsd: 0, errors: ['primary provider missing'] };
  }

  let costUsd = 0;
  const errors: string[] = [];
  const basePrompt = buildPrompt(text, options.kind ?? 'post', subredditName, {
    shareSubredditWithLlm: settings.shareSubredditWithLlm,
  });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const prompt = attempt === 0 ? basePrompt : `${basePrompt}\n\n${RETRY_SUFFIX}`;
    const estimate = estimateStage2CostUsd(providers.primary.provider, prompt, STAGE2_MAX_TOKENS);
    const reservation = await tryReserveBudget(
      redis,
      subredditName,
      estimate.estimatedCostUsd,
      settings.dailyBudgetUsd,
      options.now,
    );

    if (!reservation.ok) {
      return { kind: 'budget_exhausted', costUsd, errors };
    }

    const request: LLMRequest = {
      prompt,
      maxTokens: STAGE2_MAX_TOKENS,
      temperature: 0,
      timeoutMs: STAGE2_TIMEOUT_MS,
      responseSchema: STAGE2_RESPONSE_JSON_SCHEMA,
      thinkingBudget: 0,
    };
    const result = await callWithFailover(
      redis,
      providers.primary,
      providers.fallback,
      request,
      options.breakerOptions,
    );
    if (result.errors.length > 0) {
      await incrementProviderFailures(redis, subredditName, result.errors.length, options.now);
    }

    if (!result.response || result.degraded) {
      await settleBudget(redis, subredditName, reservation.reservedUsd, 0, options.now);
      errors.push(...result.errors.map((error) => `${error.providerId}: ${error.message}`));
      return { kind: 'degraded', costUsd, errors };
    }

    costUsd += result.response.costUsd;
    await settleBudget(
      redis,
      subredditName,
      reservation.reservedUsd,
      result.response.costUsd,
      options.now,
    );

    try {
      return {
        kind: 'success',
        parsed: parseStage2ResponseText(result.response.text),
        response: result.response,
        providerId: result.providerId ?? providers.primary.provider.id,
        costUsd,
        parseRetries: attempt,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`parse: ${message}`);
      await incrementParseFailure(redis, subredditName, options.now);

      if (attempt === 1) {
        return { kind: 'degraded', costUsd, errors };
      }
    }
  }

  return { kind: 'degraded', costUsd, errors };
}

interface ResolvedProviders {
  primary?: {
    provider: LLMProvider;
    apiKey: string;
  };
  fallback?: {
    provider: LLMProvider;
    apiKey: string;
  };
}

function resolveProviders(
  ctx: DetectionPipelineContext,
  settings: PipelineSettings,
): ResolvedProviders {
  const selectedPrimary = ctx.primaryProvider ?? providerForSetting(settings.llmProvider);
  const selectedFallback = ctx.fallbackProvider;
  const legacyPrimaryKey = settings.geminiApiKey ?? settings.testKey ?? settings.groqApiKey;
  const primaryKey =
    settings.llmApiKey ??
    providerKey(selectedPrimary.id, settings) ??
    (ctx.primaryProvider ? legacyPrimaryKey : undefined);
  const fallbackKey = selectedFallback ? providerKey(selectedFallback.id, settings) : undefined;

  return {
    primary: primaryKey ? { provider: selectedPrimary, apiKey: primaryKey } : undefined,
    fallback:
      selectedFallback && fallbackKey
        ? { provider: selectedFallback, apiKey: fallbackKey }
        : undefined,
  };
}

async function resolvePipelineSettings(source?: PipelineSettingsSource): Promise<PipelineSettings> {
  const allSettings = await source?.getAll?.().catch(() => undefined);

  return {
    enableStage2: await getBooleanSetting(
      source,
      allSettings,
      'enableStage2',
      DEFAULT_DETECTION_SETTINGS.enableStage2,
    ),
    stage2ThresholdLow: await getNumberSetting(
      source,
      allSettings,
      'thresholdLow',
      DEFAULT_DETECTION_SETTINGS.stage2ThresholdLow,
      'stage2ThresholdLow',
    ),
    stage2ThresholdHigh: await getNumberSetting(
      source,
      allSettings,
      'thresholdHigh',
      DEFAULT_DETECTION_SETTINGS.stage2ThresholdHigh,
      'stage2ThresholdHigh',
    ),
    minBodyLength: await getNumberSetting(
      source,
      allSettings,
      'minBodyLength',
      DEFAULT_DETECTION_SETTINGS.minBodyLength,
    ),
    dailyBudgetUsd: await getNumberSetting(
      source,
      allSettings,
      'dailyBudgetUSD',
      DEFAULT_DETECTION_SETTINGS.dailyBudgetUsd,
      'dailyBudgetUsd',
    ),
    fusionWeightLlm: await getNumberSetting(
      source,
      allSettings,
      'fusionWeightLlm',
      DEFAULT_DETECTION_SETTINGS.fusionWeightLlm,
    ),
    fusionMode: await getFusionModeSetting(
      source,
      allSettings,
      DEFAULT_DETECTION_SETTINGS.fusionMode,
    ),
    shareSubredditWithLlm: await getBooleanSetting(
      source,
      allSettings,
      'shareSubredditWithLlm',
      DEFAULT_DETECTION_SETTINGS.shareSubredditWithLlm,
    ),
    llmProvider: await getStringSetting(
      source,
      allSettings,
      'llmProvider',
      DEFAULT_DETECTION_SETTINGS.llmProvider,
    ).then((value) => value ?? DEFAULT_DETECTION_SETTINGS.llmProvider),
    llmApiKey: await getStringSetting(source, allSettings, 'llmApiKey'),
    geminiApiKey: await getStringSetting(source, allSettings, 'geminiApiKey'),
    groqApiKey: await getStringSetting(source, allSettings, 'groqApiKey'),
    testKey: await getStringSetting(source, allSettings, 'testKey'),
  };
}

async function getStringSetting(
  source: PipelineSettingsSource | undefined,
  allSettings: Record<string, unknown> | undefined,
  name: string,
  fallback?: string,
): Promise<string | undefined> {
  const value = await readSetting(source, allSettings, name);
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
}

async function getNumberSetting(
  source: PipelineSettingsSource | undefined,
  allSettings: Record<string, unknown> | undefined,
  name: string,
  fallback: number,
  legacyName?: string,
): Promise<number> {
  const value = await readSetting(source, allSettings, name);
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  if (legacyName) {
    return getNumberSetting(source, allSettings, legacyName, fallback);
  }

  return fallback;
}

async function getBooleanSetting(
  source: PipelineSettingsSource | undefined,
  allSettings: Record<string, unknown> | undefined,
  name: string,
  fallback: boolean,
): Promise<boolean> {
  const value = await readSetting(source, allSettings, name);
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    return value.toLowerCase() === 'true';
  }

  return fallback;
}

async function getFusionModeSetting(
  source: PipelineSettingsSource | undefined,
  allSettings: Record<string, unknown> | undefined,
  fallback: FusionMode,
): Promise<FusionMode> {
  const value = await readSetting(source, allSettings, 'fusionMode');
  return value === 'weighted' || value === 'logit' ? value : fallback;
}

async function readSetting(
  source: PipelineSettingsSource | undefined,
  allSettings: Record<string, unknown> | undefined,
  name: string,
): Promise<unknown> {
  if (source?.get) {
    const value = await source.get<unknown>(name).catch(() => undefined);
    if (value !== undefined) {
      return value;
    }
  }

  return allSettings?.[name];
}

async function incrementParseFailure(
  redis: Stage2Redis,
  subredditName: string,
  now = new Date(),
): Promise<void> {
  const key = keys.stage2Metric(subredditName, todayUtc(now), 'parse_failure');
  await redis.incrBy(key, 1);
  await redis.expire(key, METRIC_TTL_SECONDS);
}

async function incrementProviderFailures(
  redis: Stage2Redis,
  subredditName: string,
  count: number,
  now = new Date(),
): Promise<void> {
  const key = keys.stage2Metric(subredditName, todayUtc(now), 'provider_failure');
  await redis.incrBy(key, count);
  await redis.expire(key, METRIC_TTL_SECONDS);
}

function providerModel(provider: LLMProvider): string {
  return provider.model ?? provider.id;
}

function providerKey(providerId: string, settings: PipelineSettings): string | undefined {
  if (providerId === 'gemini') {
    return settings.geminiApiKey ?? settings.testKey;
  }
  if (providerId === 'groq') {
    return settings.groqApiKey;
  }

  return undefined;
}

function hasStage2Redis(redis: PipelineRedis): redis is Stage2Redis {
  return (
    typeof redis.set === 'function' &&
    typeof redis.expire === 'function' &&
    typeof redis.incrBy === 'function'
  );
}

function hasAuditRedis(redis: Stage2Redis): redis is AuditCapableRedis {
  return typeof redis.zCard === 'function' && typeof redis.zRemRangeByRank === 'function';
}

function withAuditBreakerOptions(
  redis: Stage2Redis,
  subredditName: string,
  options: BreakerOptions = {},
): BreakerOptions {
  if (!hasAuditRedis(redis)) {
    return options;
  }

  return {
    ...options,
    onStateChange: async (event) => {
      await options.onStateChange?.(event);
      if (event.to !== 'OPEN' && event.to !== 'CLOSED') {
        return;
      }

      await appendAudit(redis, subredditName, {
        type: event.to === 'OPEN' ? 'CIRCUIT_OPEN' : 'CIRCUIT_CLOSED',
        ts: event.ts,
        meta: {
          providerId: event.providerId,
          from: event.from,
          failures: event.failures,
        },
      });
    },
  };
}

function summarizeFeatureScores(
  features: Record<string, FeatureOutput>,
  weights: Record<string, number>,
): FeatureScoreRecord[] {
  return Object.entries(features)
    .map(([id, output]) => {
      const weight = weights[id] ?? 0;
      return {
        id,
        label: humanFeatureName(id),
        score: output.score,
        raw: output.raw,
        weight,
        contribution: output.score * weight,
      };
    })
    .sort((left, right) => Math.abs(right.contribution) - Math.abs(left.contribution));
}

function humanFeatureName(id: string): string {
  return id
    .split('_')
    .map((word) => (word.length === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}
