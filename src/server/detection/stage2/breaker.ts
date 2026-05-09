import { keys } from '../../storage/keys';

export type BreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export const DEFAULT_BREAKER_OPTIONS = {
  failureThreshold: 5,
  cooldownMs: 10 * 60 * 1000,
} as const;

export class CircuitBreakerOpenError extends Error {
  readonly providerId: string;
  readonly state: BreakerState;

  constructor(providerId: string, state: BreakerState) {
    super(`Circuit breaker is ${state} for provider ${providerId}`);
    this.name = 'CircuitBreakerOpenError';
    this.providerId = providerId;
    this.state = state;
  }
}

interface BreakerRedis {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export interface BreakerOptions {
  failureThreshold?: number;
  cooldownMs?: number;
  nowMs?: number;
  onStateChange?: (event: {
    providerId: string;
    from: BreakerState;
    to: BreakerState;
    failures: number;
    ts: number;
  }) => Promise<void> | void;
}

export interface BreakerRecord {
  state: BreakerState;
  failures: number;
  openedAt?: number;
  updatedAt: number;
}

export async function callWithBreaker<T>(
  redis: BreakerRedis,
  providerId: string,
  fn: () => Promise<T>,
  opts: BreakerOptions = {},
): Promise<T> {
  const options = normalizeOptions(opts);
  const key = keys.breaker(providerId);
  const record = await readBreaker(redis, key);
  const effectiveState = getEffectiveState(record, options.nowMs, options.cooldownMs);
  await notifyStateChange(providerId, record, effectiveState, options);

  if (effectiveState.state === 'OPEN') {
    await writeBreaker(redis, key, effectiveState, options.cooldownMs);
    throw new CircuitBreakerOpenError(providerId, 'OPEN');
  }

  try {
    const result = await fn();
    const next = {
      state: 'CLOSED' as const,
      failures: 0,
      updatedAt: options.nowMs,
    };
    await writeBreaker(redis, key, next, options.cooldownMs);
    await notifyStateChange(providerId, effectiveState, next, options);
    return result;
  } catch (error) {
    const failures =
      effectiveState.state === 'HALF_OPEN' ? options.failureThreshold : effectiveState.failures + 1;
    const opened = effectiveState.state === 'HALF_OPEN' || failures >= options.failureThreshold;
    const next = opened
      ? {
          state: 'OPEN' as const,
          failures,
          openedAt: options.nowMs,
          updatedAt: options.nowMs,
        }
      : {
          state: 'CLOSED' as const,
          failures,
          updatedAt: options.nowMs,
        };
    await writeBreaker(redis, key, next, options.cooldownMs);
    await notifyStateChange(providerId, effectiveState, next, options);
    throw error;
  }
}

export async function getBreakerState(
  redis: Pick<BreakerRedis, 'get'>,
  providerId: string,
  opts: Pick<BreakerOptions, 'cooldownMs' | 'nowMs'> = {},
): Promise<BreakerRecord> {
  const options = normalizeOptions(opts);
  return getEffectiveState(
    await readBreaker(redis, keys.breaker(providerId)),
    options.nowMs,
    options.cooldownMs,
  );
}

async function readBreaker(redis: Pick<BreakerRedis, 'get'>, key: string): Promise<BreakerRecord> {
  const raw = await redis.get(key);
  if (!raw) {
    return {
      state: 'CLOSED',
      failures: 0,
      updatedAt: Date.now(),
    };
  }

  try {
    const parsed = JSON.parse(raw) as Partial<BreakerRecord>;
    if (
      (parsed.state === 'CLOSED' || parsed.state === 'OPEN' || parsed.state === 'HALF_OPEN') &&
      typeof parsed.failures === 'number' &&
      typeof parsed.updatedAt === 'number'
    ) {
      return {
        state: parsed.state,
        failures: parsed.failures,
        openedAt: typeof parsed.openedAt === 'number' ? parsed.openedAt : undefined,
        updatedAt: parsed.updatedAt,
      };
    }
  } catch {
    // Fall through to a closed breaker; malformed state should not block detection.
  }

  return {
    state: 'CLOSED',
    failures: 0,
    updatedAt: Date.now(),
  };
}

function getEffectiveState(
  record: BreakerRecord,
  nowMs: number,
  cooldownMs: number,
): BreakerRecord {
  if (
    record.state === 'OPEN' &&
    record.openedAt !== undefined &&
    nowMs - record.openedAt >= cooldownMs
  ) {
    return {
      state: 'HALF_OPEN',
      failures: record.failures,
      openedAt: record.openedAt,
      updatedAt: nowMs,
    };
  }

  return record;
}

async function writeBreaker(
  redis: Pick<BreakerRedis, 'set' | 'expire'>,
  key: string,
  record: BreakerRecord,
  cooldownMs: number,
): Promise<void> {
  await redis.set(key, JSON.stringify(record));
  await redis.expire(key, Math.ceil((cooldownMs * 2) / 1000));
}

function normalizeOptions(
  opts: BreakerOptions,
): Required<Omit<BreakerOptions, 'onStateChange'>> & Pick<BreakerOptions, 'onStateChange'> {
  const failureThreshold = opts.failureThreshold ?? DEFAULT_BREAKER_OPTIONS.failureThreshold;
  const cooldownMs = opts.cooldownMs ?? DEFAULT_BREAKER_OPTIONS.cooldownMs;
  const nowMs = opts.nowMs ?? Date.now();

  if (!Number.isInteger(failureThreshold) || failureThreshold <= 0) {
    throw new RangeError('failureThreshold must be a positive integer');
  }
  if (!Number.isFinite(cooldownMs) || cooldownMs <= 0) {
    throw new RangeError('cooldownMs must be positive');
  }

  return { failureThreshold, cooldownMs, nowMs };
}

async function notifyStateChange(
  providerId: string,
  previous: BreakerRecord,
  next: BreakerRecord,
  options: Pick<BreakerOptions, 'onStateChange'> & { nowMs: number },
): Promise<void> {
  if (previous.state === next.state) {
    return;
  }

  await options.onStateChange?.({
    providerId,
    from: previous.state,
    to: next.state,
    failures: next.failures,
    ts: next.updatedAt ?? options.nowMs,
  });
}
