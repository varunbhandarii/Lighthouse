import { providers } from '../detection/stage2/providers';
import type { ProviderId } from '../detection/stage2/providers';

export type LlmProviderId = 'gemini_flash' | 'groq_llama' | 'openai' | 'anthropic';

export interface LighthouseSettingsValues {
  llmProvider?: string;
  llmApiKey?: string;
  enableStage2?: boolean;
  thresholdLow?: number;
  thresholdHigh?: number;
  flagThreshold?: number;
  autoModNoteAt?: number;
  minBodyLength?: number;
  dailyBudgetUSD?: number;
  scopePosts?: boolean;
  scopeComments?: boolean;
  ignoreModerators?: boolean;
  ignoreContributors?: boolean;
  calibrationAuto?: boolean;
  weeklyDigestEnabled?: boolean;
  stage2ThresholdLow?: number;
  stage2ThresholdHigh?: number;
  dailyBudgetUsd?: number;
  geminiApiKey?: string;
  groqApiKey?: string;
  testKey?: string;
}

export const LIGHTHOUSE_SETTING_NAMES = [
  'llmProvider',
  'llmApiKey',
  'enableStage2',
  'thresholdLow',
  'thresholdHigh',
  'flagThreshold',
  'autoModNoteAt',
  'minBodyLength',
  'dailyBudgetUSD',
  'scopePosts',
  'scopeComments',
  'ignoreModerators',
  'ignoreContributors',
  'calibrationAuto',
  'weeklyDigestEnabled',
] as const;

export const LIGHTHOUSE_SETTING_GROUPS = [
  {
    label: 'LLM Provider',
    names: ['llmProvider', 'llmApiKey', 'enableStage2'],
  },
  {
    label: 'Detection thresholds',
    names: ['thresholdLow', 'thresholdHigh', 'flagThreshold', 'autoModNoteAt', 'minBodyLength'],
  },
  {
    label: 'Cost',
    names: ['dailyBudgetUSD'],
  },
  {
    label: 'Scope',
    names: ['scopePosts', 'scopeComments', 'ignoreModerators', 'ignoreContributors'],
  },
  {
    label: 'Calibration',
    names: ['calibrationAuto'],
  },
  {
    label: 'Digest',
    names: ['weeklyDigestEnabled'],
  },
] as const;

export const LIGHTHOUSE_SETTINGS_DEFAULTS = {
  llmProvider: 'gemini_flash' satisfies LlmProviderId,
  enableStage2: false,
  thresholdLow: 0.35,
  thresholdHigh: 0.75,
  flagThreshold: 0.75,
  autoModNoteAt: 0.95,
  minBodyLength: 80,
  dailyBudgetUSD: 1,
  scopePosts: true,
  scopeComments: true,
  ignoreModerators: true,
  ignoreContributors: false,
  calibrationAuto: false,
  weeklyDigestEnabled: true,
} as const;

export const LLM_PROVIDER_OPTIONS: Array<{ label: string; value: LlmProviderId }> = [
  { label: 'Gemini Flash', value: 'gemini_flash' },
  { label: 'Groq Llama', value: 'groq_llama' },
  { label: 'OpenAI', value: 'openai' },
  { label: 'Anthropic', value: 'anthropic' },
];

export function normalizeLighthouseSettings(
  raw: LighthouseSettingsValues = {},
): Required<
  Omit<LighthouseSettingsValues, 'llmApiKey' | 'geminiApiKey' | 'groqApiKey' | 'testKey'>
> &
  Pick<LighthouseSettingsValues, 'llmApiKey' | 'geminiApiKey' | 'groqApiKey' | 'testKey'> {
  return {
    llmProvider: normalizeProvider(raw.llmProvider),
    llmApiKey: cleanString(raw.llmApiKey),
    enableStage2: booleanValue(raw.enableStage2, LIGHTHOUSE_SETTINGS_DEFAULTS.enableStage2),
    thresholdLow: numberValue(
      raw.thresholdLow ?? raw.stage2ThresholdLow,
      LIGHTHOUSE_SETTINGS_DEFAULTS.thresholdLow,
    ),
    thresholdHigh: numberValue(
      raw.thresholdHigh ?? raw.stage2ThresholdHigh,
      LIGHTHOUSE_SETTINGS_DEFAULTS.thresholdHigh,
    ),
    flagThreshold: numberValue(raw.flagThreshold, LIGHTHOUSE_SETTINGS_DEFAULTS.flagThreshold),
    autoModNoteAt: numberValue(raw.autoModNoteAt, LIGHTHOUSE_SETTINGS_DEFAULTS.autoModNoteAt),
    minBodyLength: numberValue(raw.minBodyLength, LIGHTHOUSE_SETTINGS_DEFAULTS.minBodyLength),
    dailyBudgetUSD: numberValue(
      raw.dailyBudgetUSD ?? raw.dailyBudgetUsd,
      LIGHTHOUSE_SETTINGS_DEFAULTS.dailyBudgetUSD,
    ),
    scopePosts: booleanValue(raw.scopePosts, LIGHTHOUSE_SETTINGS_DEFAULTS.scopePosts),
    scopeComments: booleanValue(raw.scopeComments, LIGHTHOUSE_SETTINGS_DEFAULTS.scopeComments),
    ignoreModerators: booleanValue(
      raw.ignoreModerators,
      LIGHTHOUSE_SETTINGS_DEFAULTS.ignoreModerators,
    ),
    ignoreContributors: booleanValue(
      raw.ignoreContributors,
      LIGHTHOUSE_SETTINGS_DEFAULTS.ignoreContributors,
    ),
    calibrationAuto: booleanValue(
      raw.calibrationAuto,
      LIGHTHOUSE_SETTINGS_DEFAULTS.calibrationAuto,
    ),
    weeklyDigestEnabled: booleanValue(
      raw.weeklyDigestEnabled,
      LIGHTHOUSE_SETTINGS_DEFAULTS.weeklyDigestEnabled,
    ),
    stage2ThresholdLow: numberValue(
      raw.thresholdLow ?? raw.stage2ThresholdLow,
      LIGHTHOUSE_SETTINGS_DEFAULTS.thresholdLow,
    ),
    stage2ThresholdHigh: numberValue(
      raw.thresholdHigh ?? raw.stage2ThresholdHigh,
      LIGHTHOUSE_SETTINGS_DEFAULTS.thresholdHigh,
    ),
    dailyBudgetUsd: numberValue(
      raw.dailyBudgetUSD ?? raw.dailyBudgetUsd,
      LIGHTHOUSE_SETTINGS_DEFAULTS.dailyBudgetUSD,
    ),
    geminiApiKey: cleanString(raw.geminiApiKey),
    groqApiKey: cleanString(raw.groqApiKey),
    testKey: cleanString(raw.testKey),
  };
}

export function validateSettingValue(
  name: string | undefined,
  value: unknown,
  rawSettings: LighthouseSettingsValues = {},
): string | undefined {
  const settings = normalizeLighthouseSettings({
    ...rawSettings,
    ...(name ? { [name]: value } : {}),
  });
  const thresholdError = validateThresholdOrder(settings);

  if (
    name === 'thresholdLow' ||
    name === 'thresholdHigh' ||
    name === 'flagThreshold' ||
    name === 'autoModNoteAt'
  ) {
    const parsed = numberValue(value, Number.NaN);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
      return 'Thresholds must be numbers from 0 to 1.';
    }

    return thresholdError;
  }

  if (name === 'minBodyLength') {
    const parsed = numberValue(value, Number.NaN);
    return parsed >= 20 && parsed <= 1000 ? undefined : 'Minimum body length must be 20-1000.';
  }

  if (name === 'dailyBudgetUSD') {
    const parsed = numberValue(value, Number.NaN);
    return parsed >= 0 && parsed <= 50 ? undefined : 'Daily budget must be from $0 to $50.';
  }

  if (name === 'enableStage2' || name === 'llmApiKey') {
    return validateStage2KeyRequirement(settings);
  }

  if (name === 'llmProvider' && !isLlmProviderId(settings.llmProvider)) {
    return 'Choose one of Gemini Flash, Groq Llama, OpenAI, or Anthropic.';
  }

  return thresholdError ?? validateStage2KeyRequirement(settings);
}

export function validateAllSettings(rawSettings: LighthouseSettingsValues): string[] {
  const settings = normalizeLighthouseSettings(rawSettings);
  return [
    validateThresholdOrder(settings),
    validateSettingValue('minBodyLength', settings.minBodyLength, settings),
    validateSettingValue('dailyBudgetUSD', settings.dailyBudgetUSD, settings),
    validateStage2KeyRequirement(settings),
  ].filter((error): error is string => typeof error === 'string');
}

export function providerIdForSetting(provider: string | undefined): ProviderId {
  switch (normalizeProvider(provider)) {
    case 'groq_llama':
      return 'groq';
    case 'openai':
      return 'openai';
    case 'anthropic':
      return 'anthropic';
    case 'gemini_flash':
    default:
      return 'gemini';
  }
}

export function providerForSetting(provider: string | undefined) {
  return providers[providerIdForSetting(provider)];
}

export function apiKeyForSettings(raw: LighthouseSettingsValues): string | undefined {
  const settings = normalizeLighthouseSettings(raw);
  const providerId = providerIdForSetting(settings.llmProvider);

  if (settings.llmApiKey) {
    return settings.llmApiKey;
  }
  if (providerId === 'gemini') {
    return settings.geminiApiKey ?? settings.testKey;
  }
  if (providerId === 'groq') {
    return settings.groqApiKey;
  }

  return undefined;
}

export function isStage2Active(raw: LighthouseSettingsValues): boolean {
  const settings = normalizeLighthouseSettings(raw);
  return settings.enableStage2 && Boolean(apiKeyForSettings(settings));
}

function validateThresholdOrder(settings: {
  thresholdLow: number;
  flagThreshold: number;
  thresholdHigh: number;
  autoModNoteAt: number;
}): string | undefined {
  const values = [
    settings.thresholdLow,
    settings.flagThreshold,
    settings.thresholdHigh,
    settings.autoModNoteAt,
  ];
  if (values.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) {
    return 'All thresholds must be numbers from 0 to 1.';
  }
  if (!(settings.thresholdLow < settings.flagThreshold)) {
    return 'Lower gray-zone threshold must be below the flag threshold.';
  }
  if (!(settings.flagThreshold <= settings.thresholdHigh)) {
    return 'Flag threshold must be at or below the upper gray-zone threshold.';
  }
  if (!(settings.thresholdHigh <= settings.autoModNoteAt)) {
    return 'Upper gray-zone threshold must be at or below the mod-note threshold.';
  }

  return undefined;
}

function validateStage2KeyRequirement(settings: {
  enableStage2: boolean;
  llmApiKey?: string;
  geminiApiKey?: string;
  groqApiKey?: string;
  testKey?: string;
}): string | undefined {
  return settings.enableStage2 && !apiKeyForSettings(settings)
    ? 'Add an LLM API key before enabling Stage 2.'
    : undefined;
}

function normalizeProvider(value: unknown): LlmProviderId {
  return isLlmProviderId(value) ? value : LIGHTHOUSE_SETTINGS_DEFAULTS.llmProvider;
}

function isLlmProviderId(value: unknown): value is LlmProviderId {
  return (
    value === 'gemini_flash' ||
    value === 'groq_llama' ||
    value === 'openai' ||
    value === 'anthropic'
  );
}

function numberValue(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  return fallback;
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    return value.toLowerCase() === 'true';
  }

  return fallback;
}

function cleanString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}
