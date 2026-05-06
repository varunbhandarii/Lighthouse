import { keys } from '../../storage/keys';

export const MICROCENTS_PER_USD = 1_000_000;
export const BUDGET_TTL_SECONDS = 36 * 60 * 60;

interface BudgetRedis {
  incrBy(key: string, increment: number): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export interface BudgetReservation {
  ok: boolean;
  spentUsd: number;
  reservedUsd: number;
  key: string;
}

export function todayUtc(date = new Date()): string {
  return date.toISOString().slice(0, 10).replace(/-/g, '');
}

export async function tryReserveBudget(
  redis: BudgetRedis,
  sub: string,
  estimatedCostUsd: number,
  dailyBudgetUsd: number,
  date = new Date(),
): Promise<BudgetReservation> {
  assertNonNegative(estimatedCostUsd, 'estimatedCostUsd');
  assertNonNegative(dailyBudgetUsd, 'dailyBudgetUsd');

  const key = keys.budget(sub, todayUtc(date));
  const dailyMicrocents = usdToMicrocents(dailyBudgetUsd);
  const reserveMicrocents = usdToMicrocents(estimatedCostUsd);
  const newTotal = await redis.incrBy(key, reserveMicrocents);
  await redis.expire(key, BUDGET_TTL_SECONDS);

  if (newTotal > dailyMicrocents) {
    await redis.incrBy(key, -reserveMicrocents);
    const previousTotal = newTotal - reserveMicrocents;
    return {
      ok: false,
      spentUsd: microcentsToUsd(previousTotal),
      reservedUsd: 0,
      key,
    };
  }

  return {
    ok: true,
    spentUsd: microcentsToUsd(newTotal),
    reservedUsd: microcentsToUsd(reserveMicrocents),
    key,
  };
}

export async function settleBudget(
  redis: BudgetRedis,
  sub: string,
  reservedUsd: number,
  actualUsd: number,
  date = new Date(),
): Promise<void> {
  assertNonNegative(reservedUsd, 'reservedUsd');
  assertNonNegative(actualUsd, 'actualUsd');

  const deltaMicrocents = usdToMicrocents(actualUsd) - usdToMicrocents(reservedUsd);
  if (deltaMicrocents === 0) {
    return;
  }

  const key = keys.budget(sub, todayUtc(date));
  await redis.incrBy(key, deltaMicrocents);
  await redis.expire(key, BUDGET_TTL_SECONDS);
}

export function usdToMicrocents(usd: number): number {
  assertNonNegative(usd, 'usd');
  return Math.round(usd * MICROCENTS_PER_USD);
}

export function microcentsToUsd(microcents: number): number {
  return microcents / MICROCENTS_PER_USD;
}

function assertNonNegative(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative finite number`);
  }
}
