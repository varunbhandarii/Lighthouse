import { LIGHTHOUSE_SETTINGS_DEFAULTS, normalizeLighthouseSettings } from './index';
import { keys } from '../storage/keys';

import type { LighthouseSettingsValues } from './index';

interface SettingsSource {
  getAll<T extends object = LighthouseSettingsValues>(): Promise<T>;
}

interface SettingsRedis {
  hGetAll(key: string): Promise<Record<string, string> | undefined>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<unknown>;
}

export type EffectiveLighthouseSettings = ReturnType<typeof normalizeLighthouseSettings>;

export const EDITABLE_SETTING_NAMES = [
  'llmProvider',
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
] as const satisfies ReadonlyArray<keyof LighthouseSettingsValues>;

export type EditableSettingName = (typeof EDITABLE_SETTING_NAMES)[number];
export type EditableSettingsOverrides = Partial<Pick<LighthouseSettingsValues, EditableSettingName>>;

export async function getEffectiveSettings(
  redis: Pick<SettingsRedis, 'hGetAll'>,
  settings: SettingsSource,
  subredditName: string,
): Promise<EffectiveLighthouseSettings> {
  const raw: LighthouseSettingsValues = await settings
    .getAll<LighthouseSettingsValues>()
    .catch(() => ({}));
  const overrides = await getSettingsOverrides(redis, subredditName);

  return normalizeLighthouseSettings({
    ...raw,
    ...overrides,
  });
}

export async function getSettingsOverrides(
  redis: Pick<SettingsRedis, 'hGetAll'>,
  subredditName: string,
): Promise<EditableSettingsOverrides> {
  const raw =
    (await redis.hGetAll(keys.cfg(subredditName)).catch(() => undefined)) ??
    ({} as Record<string, string>);
  const overrides: EditableSettingsOverrides = {};

  for (const name of EDITABLE_SETTING_NAMES) {
    const value = raw[name];
    if (value !== undefined) {
      Object.assign(overrides, { [name]: parseStoredSetting(name, value) });
    }
  }

  return overrides;
}

export async function saveSettingsOverrides(
  redis: Pick<SettingsRedis, 'hSet'>,
  subredditName: string,
  values: EditableSettingsOverrides,
  now = Date.now(),
): Promise<void> {
  const fieldValues: Record<string, string> = {
    settingsUpdatedAt: String(now),
  };

  for (const name of EDITABLE_SETTING_NAMES) {
    const value = values[name];
    if (value !== undefined) {
      fieldValues[name] = serializeSetting(value);
    }
  }

  await redis.hSet(keys.cfg(subredditName), fieldValues);
}

export function effectiveSettingsSource(
  redis: Pick<SettingsRedis, 'hGetAll'>,
  settings: SettingsSource,
  subredditName: string,
): SettingsSource & { get<T = unknown>(name: string): Promise<T | undefined> } {
  let cached: Promise<EffectiveLighthouseSettings> | undefined;
  const load = () => {
    cached ??= getEffectiveSettings(redis, settings, subredditName);
    return cached;
  };

  return {
    async getAll<T extends object = LighthouseSettingsValues>(): Promise<T> {
      return (await load()) as T;
    },
    async get<T = unknown>(name: string): Promise<T | undefined> {
      const allSettings = (await load()) as Record<string, unknown>;
      return allSettings[name] as T | undefined;
    },
  };
}

export async function saveFlagThresholdOverride(
  redis: Pick<SettingsRedis, 'hSet'>,
  subredditName: string,
  threshold: number,
  now = Date.now(),
): Promise<void> {
  await redis.hSet(keys.cfg(subredditName), {
    flagThreshold: threshold.toFixed(2),
    flagThresholdUpdatedAt: String(now),
  });
}

function parseStoredSetting(name: EditableSettingName, value: string): string | number | boolean {
  const defaultValue = LIGHTHOUSE_SETTINGS_DEFAULTS[name];
  if (typeof defaultValue === 'boolean') {
    return value === 'true';
  }
  if (typeof defaultValue === 'number') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : defaultValue;
  }

  return value;
}

function serializeSetting(value: string | number | boolean | undefined): string {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? String(value) : value.toFixed(3);
  }

  return String(value ?? '');
}
