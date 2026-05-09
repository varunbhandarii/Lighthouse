export type FusionMode = 'weighted' | 'logit';

export const DEFAULT_DETECTION_SETTINGS = {
  enableStage2: false,
  stage2ThresholdLow: 0.35,
  stage2ThresholdHigh: 0.75,
  flagThreshold: 0.75,
  autoModNoteAt: 0.95,
  minBodyLength: 80,
  dailyBudgetUsd: 1.0,
  scopePosts: true,
  scopeComments: true,
  ignoreModerators: true,
  ignoreContributors: false,
  calibrationAuto: false,
  weeklyDigestEnabled: true,
  llmProvider: 'gemini_flash',
  shareSubredditWithLlm: true,
  fusionWeightLlm: 0.8,
  fusionMode: 'logit' satisfies FusionMode,
} as const;
