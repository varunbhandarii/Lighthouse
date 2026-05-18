import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  LIGHTHOUSE_SETTING_GROUPS,
  LIGHTHOUSE_SETTING_NAMES,
  LIGHTHOUSE_SETTINGS_DEFAULTS,
  apiKeyForSettings,
  isStage2Active,
  normalizeLighthouseSettings,
  providerIdForSetting,
  validateAllSettings,
  validateSettingValue,
} from '../../src/server/settings';

describe('settings schema', () => {
  it('declares the 15 Lighthouse settings in devvit.json', () => {
    const devvit = JSON.parse(fs.readFileSync(path.resolve('devvit.json'), 'utf8')) as {
      settings: {
        global: Record<string, unknown>;
        subreddit: Record<string, unknown>;
      };
    };
    const configuredNames = [
      ...Object.keys(devvit.settings.global),
      ...Object.keys(devvit.settings.subreddit),
    ];

    expect(configuredNames).toHaveLength(15);
    expect(new Set(configuredNames)).toEqual(new Set(LIGHTHOUSE_SETTING_NAMES));
    expect(devvit.settings.global).toEqual({});
    expect(devvit.settings.subreddit.llmApiKey).toMatchObject({
      type: 'string',
      placeholder: 'Paste a Gemini or OpenAI API key',
    });
    expect(devvit.settings.subreddit.llmApiKey).not.toHaveProperty('isSecret');
    expect(devvit.settings.subreddit.llmApiKey).not.toHaveProperty('defaultValue');
    expect(devvit.settings.subreddit.flagThreshold).toMatchObject({
      defaultValue: LIGHTHOUSE_SETTINGS_DEFAULTS.flagThreshold,
      helpText:
        'Show a badge when p(AI) is at or above this value. The default of 0.75 is chosen for precision over recall (fewer false positives, occasionally a missed flag). Lower this to 0.65-0.70 if your community prefers to catch more borderline content or has recall-sensitive moderation needs. Lighthouse will recommend a tuned value for your sub once you have provided at least 30 feedback events.',
    });
    expect(devvit.settings.subreddit.autoModNoteAt).toMatchObject({
      defaultValue: LIGHTHOUSE_SETTINGS_DEFAULTS.autoModNoteAt,
      helpText:
        'Create a native Reddit mod note at or above this score when that action is enabled. Set to 1.0 to disable. The note is always private to the mod team.',
    });
    expect(devvit.settings.subreddit.weeklyDigestEnabled).toMatchObject({
      defaultValue: LIGHTHOUSE_SETTINGS_DEFAULTS.weeklyDigestEnabled,
      helpText: "We'll send a brief modmail every Monday with last-week's stats.",
    });
  });

  it('keeps all setting groups represented', () => {
    const groupedNames = LIGHTHOUSE_SETTING_GROUPS.flatMap((group) => group.names);

    expect(new Set(groupedNames)).toEqual(new Set(LIGHTHOUSE_SETTING_NAMES));
  });
});

describe('settings validation', () => {
  it('rejects inverted thresholds', () => {
    expect(
      validateSettingValue('thresholdHigh', 0.5, {
        thresholdLow: 0.9,
        flagThreshold: 0.7,
        autoModNoteAt: 0.95,
      }),
    ).toMatch('Lower gray-zone threshold');
  });

  it('bounds numeric controls', () => {
    expect(validateSettingValue('thresholdLow', -0.1)).toMatch('Thresholds');
    expect(validateSettingValue('minBodyLength', 10)).toMatch('20-1000');
    expect(validateSettingValue('dailyBudgetUSD', 51)).toMatch('$0 to $50');
  });

  it('requires an API key when Stage 2 is enabled', () => {
    expect(validateSettingValue('enableStage2', true)).toMatch('LLM API key');
    expect(
      validateSettingValue('enableStage2', true, {
        llmApiKey: 'secret',
      }),
    ).toBeUndefined();
  });

  it('rejects providers outside the current Devvit allowlist', () => {
    expect(validateSettingValue('llmProvider', 'groq_llama')).toMatch('Gemini Flash or OpenAI');
    expect(validateAllSettings({ llmProvider: 'anthropic' })).toEqual([
      'Choose Gemini Flash or OpenAI.',
    ]);
  });

  it('normalizes legacy settings and provider ids', () => {
    const normalized = normalizeLighthouseSettings({
      stage2ThresholdLow: 0.2,
      stage2ThresholdHigh: 0.8,
      dailyBudgetUsd: 2,
      llmProvider: 'openai',
      llmApiKey: 'primary',
      enableStage2: true,
    });

    expect(normalized).toMatchObject({
      thresholdLow: 0.2,
      thresholdHigh: 0.8,
      dailyBudgetUSD: 2,
      enableStage2: true,
    });
    expect(providerIdForSetting(normalized.llmProvider)).toBe('openai');
    expect(apiKeyForSettings(normalized)).toBe('primary');
    expect(isStage2Active(normalized)).toBe(true);
  });

  it('falls back from older disallowed provider settings', () => {
    const normalized = normalizeLighthouseSettings({
      llmProvider: 'groq_llama',
    });

    expect(normalized.llmProvider).toBe('gemini_flash');
    expect(providerIdForSetting('anthropic')).toBe('gemini');
  });

  it('uses plain setup copy in the Devvit settings surface', () => {
    const devvit = JSON.parse(fs.readFileSync(path.resolve('devvit.json'), 'utf8')) as {
      settings: {
        global: Record<string, { helpText?: string; label?: string }>;
        subreddit: Record<string, { helpText?: string; label?: string }>;
      };
    };
    const settingsCopy = [
      ...Object.values(devvit.settings.global),
      ...Object.values(devvit.settings.subreddit),
    ]
      .flatMap((setting) => [setting.label, setting.helpText])
      .filter((value): value is string => typeof value === 'string')
      .join('\n');

    expect(settingsCopy).not.toMatch(/Stage 1|Stage 2|verdict|gray-zone/i);
    expect(settingsCopy).toContain('Enable LLM review');
    expect(settingsCopy).toContain('Borderline low');
  });

  it('validates the default settings as a complete set', () => {
    expect(validateAllSettings({})).toEqual([]);
    expect(normalizeLighthouseSettings({})).toMatchObject({
      thresholdLow: 0.35,
      thresholdHigh: 0.75,
      flagThreshold: 0.75,
    });
  });
});
