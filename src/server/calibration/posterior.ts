import { keys } from '../storage/keys';

export const CANDIDATE_THRESHOLDS = [0.65, 0.75, 0.85, 0.95] as const;

export type CalibrationThreshold = (typeof CANDIDATE_THRESHOLDS)[number];
export type CalibrationOutcome = 'YES' | 'NO';

export interface BetaPosterior {
  alpha: number;
  beta: number;
  updatedAt: number;
}

export interface CalibrationRedis {
  hGetAll(key: string): Promise<Record<string, string> | undefined>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<unknown>;
  hIncrBy(key: string, field: string, increment: number): Promise<number>;
  hSetNX?(key: string, field: string, value: string): Promise<number>;
}

export function thresholdKey(threshold: CalibrationThreshold): string {
  return threshold.toFixed(2);
}

export async function getPosterior(
  redis: Pick<CalibrationRedis, 'hGetAll'>,
  subredditName: string,
  threshold: CalibrationThreshold,
): Promise<BetaPosterior> {
  const raw = await redis.hGetAll(keys.calibration(subredditName, thresholdKey(threshold)));
  if (!raw || (!raw.alpha && !raw.beta)) {
    return defaultPosterior();
  }

  return {
    alpha: positiveInt(raw.alpha, 1),
    beta: positiveInt(raw.beta, 1),
    updatedAt: nonNegativeInt(raw.updatedAt, 0),
  };
}

export async function bumpPosterior(
  redis: CalibrationRedis,
  subredditName: string,
  threshold: CalibrationThreshold,
  outcome: CalibrationOutcome,
  now = Date.now(),
): Promise<void> {
  const key = keys.calibration(subredditName, thresholdKey(threshold));
  await ensurePosteriorInitialized(redis, key);
  await redis.hIncrBy(key, outcome === 'YES' ? 'alpha' : 'beta', 1);
  await redis.hSet(key, { updatedAt: String(now) });
}

export async function bumpPosteriorsForFeedback(
  redis: CalibrationRedis,
  subredditName: string,
  pAi: number,
  feedback: 'YES' | 'NO' | 'UNSURE',
  now = Date.now(),
  feedbackEventId?: string,
): Promise<CalibrationThreshold[]> {
  if (feedback === 'UNSURE') {
    return [];
  }

  if (feedbackEventId && redis.hSetNX) {
    const added = await redis.hSetNX(
      keys.calibrationSeen(subredditName),
      feedbackEventId,
      String(now),
    );
    if (added === 0) {
      return [];
    }
  }

  const crossed = CANDIDATE_THRESHOLDS.filter((threshold) => pAi >= threshold);
  for (const threshold of crossed) {
    await bumpPosterior(redis, subredditName, threshold, feedback, now);
  }

  return crossed;
}

export function posteriorMean(posterior: BetaPosterior): number {
  return posterior.alpha / (posterior.alpha + posterior.beta);
}

export function observedFeedbackCount(posterior: BetaPosterior): number {
  return Math.max(0, posterior.alpha + posterior.beta - 2);
}

export function betaLowerBound95(posterior: BetaPosterior): number {
  return inverseRegularizedIncompleteBeta(0.025, posterior.alpha, posterior.beta);
}

export function betaUpperBound95(posterior: BetaPosterior): number {
  return inverseRegularizedIncompleteBeta(0.975, posterior.alpha, posterior.beta);
}

export function regularizedIncompleteBeta(x: number, alpha: number, beta: number): number {
  if (x <= 0) {
    return 0;
  }
  if (x >= 1) {
    return 1;
  }
  if (alpha <= 0 || beta <= 0) {
    throw new Error('Beta parameters must be positive.');
  }

  const bt = Math.exp(
    logGamma(alpha + beta) -
      logGamma(alpha) -
      logGamma(beta) +
      alpha * Math.log(x) +
      beta * Math.log1p(-x),
  );

  if (x < (alpha + 1) / (alpha + beta + 2)) {
    return (bt * betaContinuedFraction(alpha, beta, x)) / alpha;
  }

  return 1 - (bt * betaContinuedFraction(beta, alpha, 1 - x)) / beta;
}

function inverseRegularizedIncompleteBeta(quantile: number, alpha: number, beta: number): number {
  if (quantile <= 0) {
    return 0;
  }
  if (quantile >= 1) {
    return 1;
  }

  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    if (regularizedIncompleteBeta(mid, alpha, beta) < quantile) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return (lo + hi) / 2;
}

async function ensurePosteriorInitialized(redis: CalibrationRedis, key: string): Promise<void> {
  const raw = await redis.hGetAll(key);
  if (raw?.alpha && raw?.beta) {
    return;
  }

  await redis.hSet(key, {
    alpha: raw?.alpha ?? '1',
    beta: raw?.beta ?? '1',
  });
}

function betaContinuedFraction(alpha: number, beta: number, x: number): number {
  const maxIterations = 200;
  const epsilon = 3e-7;
  const minFloat = 1e-30;
  const qab = alpha + beta;
  const qap = alpha + 1;
  const qam = alpha - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < minFloat) {
    d = minFloat;
  }
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= maxIterations; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (beta - m) * x) / ((qam + m2) * (alpha + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < minFloat) {
      d = minFloat;
    }
    c = 1 + aa / c;
    if (Math.abs(c) < minFloat) {
      c = minFloat;
    }
    d = 1 / d;
    h *= d * c;

    aa = (-(alpha + m) * (qab + m) * x) / ((alpha + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < minFloat) {
      d = minFloat;
    }
    c = 1 + aa / c;
    if (Math.abs(c) < minFloat) {
      c = minFloat;
    }
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < epsilon) {
      break;
    }
  }

  return h;
}

function logGamma(value: number): number {
  const coefficients = [
    676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406,
    12.507343278686905, -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7,
  ];

  if (value < 0.5) {
    return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * value)) - logGamma(1 - value);
  }

  let x = 0.9999999999998099;
  const z = value - 1;
  for (let i = 0; i < coefficients.length; i += 1) {
    x += coefficients[i]! / (z + i + 1);
  }
  const t = z + coefficients.length - 0.5;

  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

function defaultPosterior(): BetaPosterior {
  return { alpha: 1, beta: 1, updatedAt: 0 };
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function nonNegativeInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}
