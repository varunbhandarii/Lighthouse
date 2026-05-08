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

export async function getEffectiveSettings(
  redis: Pick<SettingsRedis, 'hGetAll'>,
  settings: SettingsSource,
  subredditName: string,
): Promise<EffectiveLighthouseSettings> {
  const raw: LighthouseSettingsValues = await settings
    .getAll<LighthouseSettingsValues>()
    .catch(() => ({}));
  const overrides: Record<string, string> =
    (await redis.hGetAll(keys.cfg(subredditName)).catch(() => undefined)) ?? {};

  return normalizeLighthouseSettings({
    ...raw,
    flagThreshold: numberOverride(overrides?.flagThreshold, raw.flagThreshold),
    calibrationAuto: booleanOverride(overrides?.calibrationAuto, raw.calibrationAuto),
  });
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

function numberOverride(value: string | undefined, fallback: unknown): number | undefined {
  const parsed = Number(value);
  if (Number.isFinite(parsed)) {
    return parsed;
  }
  if (typeof fallback === 'number') {
    return fallback;
  }
  if (typeof fallback === 'string') {
    const fallbackParsed = Number(fallback);
    return Number.isFinite(fallbackParsed) ? fallbackParsed : undefined;
  }

  return LIGHTHOUSE_SETTINGS_DEFAULTS.flagThreshold;
}

function booleanOverride(value: string | undefined, fallback: unknown): boolean | undefined {
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  if (typeof fallback === 'boolean') {
    return fallback;
  }
  if (typeof fallback === 'string') {
    return fallback.toLowerCase() === 'true';
  }

  return LIGHTHOUSE_SETTINGS_DEFAULTS.calibrationAuto;
}
