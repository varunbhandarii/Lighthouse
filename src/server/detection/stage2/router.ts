import { DEFAULT_DETECTION_SETTINGS } from '../../settings/defaults';

export type RoutingReason =
  | 'GRAY_ZONE'
  | 'CONFIDENT_HUMAN'
  | 'CONFIDENT_AI'
  | 'TOO_SHORT'
  | 'STAGE2_DISABLED'
  | 'BUDGET_EXHAUSTED'
  | 'LLM_KEY_MISSING'
  | 'PROVIDER_UNAVAILABLE';

export interface RoutingDecision {
  runStage2: boolean;
  reason: RoutingReason;
}

export interface Stage2Thresholds {
  lo: number;
  hi: number;
}

export interface RoutingContext {
  stage2Enabled: boolean;
  budgetOk: boolean;
  tooShort: boolean;
}

export const DEFAULT_STAGE2_THRESHOLDS: Stage2Thresholds = {
  lo: DEFAULT_DETECTION_SETTINGS.stage2ThresholdLow,
  hi: DEFAULT_DETECTION_SETTINGS.stage2ThresholdHigh,
};

export function decide(
  pStage1: number,
  thresholds: Stage2Thresholds = DEFAULT_STAGE2_THRESHOLDS,
  ctx: RoutingContext,
): RoutingDecision {
  assertProbability(pStage1, 'pStage1');
  assertThresholds(thresholds);

  if (ctx.tooShort) {
    return { runStage2: false, reason: 'TOO_SHORT' };
  }
  if (!ctx.stage2Enabled) {
    return { runStage2: false, reason: 'STAGE2_DISABLED' };
  }
  if (!ctx.budgetOk) {
    return { runStage2: false, reason: 'BUDGET_EXHAUSTED' };
  }
  if (pStage1 < thresholds.lo) {
    return { runStage2: false, reason: 'CONFIDENT_HUMAN' };
  }
  if (pStage1 > thresholds.hi) {
    return { runStage2: false, reason: 'CONFIDENT_AI' };
  }

  return { runStage2: true, reason: 'GRAY_ZONE' };
}

function assertProbability(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${name} must be a probability in [0, 1]`);
  }
}

function assertThresholds(thresholds: Stage2Thresholds): void {
  assertProbability(thresholds.lo, 'thresholds.lo');
  assertProbability(thresholds.hi, 'thresholds.hi');

  if (thresholds.lo > thresholds.hi) {
    throw new RangeError('thresholds.lo must be <= thresholds.hi');
  }
}
