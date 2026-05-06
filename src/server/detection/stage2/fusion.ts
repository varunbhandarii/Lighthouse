import { DEFAULT_DETECTION_SETTINGS } from '../../settings/defaults';
import type { FusionMode } from '../../settings/defaults';

export type { FusionMode };

export const DEFAULT_FUSION_WEIGHT_LLM = DEFAULT_DETECTION_SETTINGS.fusionWeightLlm;
export const DEFAULT_FUSION_MODE: FusionMode = DEFAULT_DETECTION_SETTINGS.fusionMode;

export interface FusionOptions {
  weightLlm?: number;
  mode?: FusionMode;
}

export function fuseProbabilities(
  pStage1: number,
  pStage2: number | undefined,
  options: FusionOptions = {},
): number {
  assertProbability(pStage1, 'pStage1');

  if (pStage2 === undefined) {
    return pStage1;
  }

  assertProbability(pStage2, 'pStage2');

  const weightLlm = options.weightLlm ?? DEFAULT_FUSION_WEIGHT_LLM;
  assertProbability(weightLlm, 'weightLlm');

  const mode = options.mode ?? DEFAULT_FUSION_MODE;
  if (mode === 'weighted') {
    return weightedAverage(pStage1, pStage2, weightLlm);
  }
  if (mode === 'logit') {
    return logitAverage(pStage1, pStage2, weightLlm);
  }

  return exhaustive(mode);
}

export function weightedAverage(pStage1: number, pStage2: number, weightLlm: number): number {
  assertProbability(pStage1, 'pStage1');
  assertProbability(pStage2, 'pStage2');
  assertProbability(weightLlm, 'weightLlm');

  return clamp01(weightLlm * pStage2 + (1 - weightLlm) * pStage1);
}

export function logitAverage(pStage1: number, pStage2: number, weightLlm: number): number {
  assertProbability(pStage1, 'pStage1');
  assertProbability(pStage2, 'pStage2');
  assertProbability(weightLlm, 'weightLlm');

  const z = weightLlm * logit(pStage2) + (1 - weightLlm) * logit(pStage1);
  return sigmoid(z);
}

function logit(value: number): number {
  const bounded = Math.min(1 - Number.EPSILON, Math.max(Number.EPSILON, value));
  return Math.log(bounded / (1 - bounded));
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-value));
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function assertProbability(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${name} must be a probability in [0, 1]`);
  }
}

function exhaustive(value: never): never {
  throw new Error(`Unsupported fusion mode: ${String(value)}`);
}
