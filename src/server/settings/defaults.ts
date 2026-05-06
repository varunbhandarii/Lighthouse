export type FusionMode = 'weighted' | 'logit';

export const DEFAULT_DETECTION_SETTINGS = {
  enableStage2: false,
  stage2ThresholdLow: 0.35,
  stage2ThresholdHigh: 0.7,
  minBodyLength: 80,
  dailyBudgetUsd: 1.0,
  shareSubredditWithLlm: true,
  fusionWeightLlm: 0.7,
  fusionMode: 'logit' satisfies FusionMode,
} as const;
