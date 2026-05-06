import { createHash } from 'node:crypto';
import { z } from 'zod';

import { keys } from '../../../storage/keys';
import { Stage2Response } from '../schemas/stage2';
import { redact } from '../redact';
import { normalize } from './normalize';
import type { Stage2ResponseValue } from '../schemas/stage2';

export const STAGE2_CACHE_TTL_SECONDS = 30 * 24 * 60 * 60;
const CACHE_METRIC_TTL_SECONDS = 36 * 60 * 60;

export interface CacheEntry {
  v: Stage2ResponseValue;
  promptVersion: string;
  model: string;
  cachedAt: number;
}

interface CacheRedis {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
  incrBy?(key: string, increment: number): Promise<unknown>;
}

export interface CacheReadOptions {
  promptVersion: string;
  model: string;
  subredditName?: string;
  now?: Date;
}

export interface CacheWriteOptions {
  promptVersion: string;
  model: string;
  cachedAt?: number;
}

export interface CacheMetricsSnapshot {
  hitKey: string;
  missKey: string;
  hits: number;
  misses: number;
  hitRate: number;
}

export function contentHash(body: string): string {
  return createHash('sha256')
    .update(normalize(redact(body)))
    .digest('hex');
}

export async function getCached(
  redis: Pick<CacheRedis, 'get' | 'incrBy' | 'expire'>,
  body: string,
  options: CacheReadOptions,
): Promise<CacheEntry | null> {
  const raw = await redis.get(keys.cache(contentHash(body)));
  const entry = parseCacheEntry(raw);
  const hit =
    entry !== null &&
    entry.promptVersion === options.promptVersion &&
    entry.model === options.model;

  await incrementCacheMetric(
    redis,
    options.subredditName,
    hit ? 'cache_hit' : 'cache_miss',
    options.now,
  );

  return hit ? entry : null;
}

export async function setCached(
  redis: Pick<CacheRedis, 'set' | 'expire'>,
  body: string,
  entry: CacheEntry,
): Promise<void> {
  const key = keys.cache(contentHash(body));
  await redis.set(key, JSON.stringify(CacheEntrySchema.parse(entry)));
  await redis.expire(key, STAGE2_CACHE_TTL_SECONDS);
}

export function buildCacheEntry(v: Stage2ResponseValue, options: CacheWriteOptions): CacheEntry {
  return {
    v,
    promptVersion: options.promptVersion,
    model: options.model,
    cachedAt: options.cachedAt ?? Date.now(),
  };
}

export function cacheMetricKeys(
  subredditName: string,
  date: Date = new Date(),
): {
  hitKey: string;
  missKey: string;
} {
  const day = dayKeyUtc(date);
  return {
    hitKey: keys.cacheMetric(subredditName, day, 'cache_hit'),
    missKey: keys.cacheMetric(subredditName, day, 'cache_miss'),
  };
}

export function cacheHitRate(hits: number, misses: number): number {
  const reads = hits + misses;
  return reads === 0 ? 0 : hits / reads;
}

export function cacheMetricsSnapshot(
  subredditName: string,
  hits: number,
  misses: number,
  date: Date = new Date(),
): CacheMetricsSnapshot {
  const metricKeys = cacheMetricKeys(subredditName, date);
  return {
    ...metricKeys,
    hits,
    misses,
    hitRate: cacheHitRate(hits, misses),
  };
}

function parseCacheEntry(raw: string | null | undefined): CacheEntry | null {
  if (!raw) {
    return null;
  }

  try {
    return CacheEntrySchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function incrementCacheMetric(
  redis: Pick<CacheRedis, 'incrBy' | 'expire'>,
  subredditName: string | undefined,
  metric: 'cache_hit' | 'cache_miss',
  now: Date = new Date(),
): Promise<void> {
  if (!subredditName || !redis.incrBy) {
    return;
  }

  const key = keys.cacheMetric(subredditName, dayKeyUtc(now), metric);
  await redis.incrBy(key, 1);
  await redis.expire(key, CACHE_METRIC_TTL_SECONDS);
}

function dayKeyUtc(date: Date): string {
  return date.toISOString().slice(0, 10).replace(/-/g, '');
}

const CacheEntrySchema = z
  .object({
    v: Stage2Response,
    promptVersion: z.string().min(1),
    model: z.string().min(1),
    cachedAt: z.number().int().nonnegative(),
  })
  .strict();
