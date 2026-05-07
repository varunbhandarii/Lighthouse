import { Hono } from 'hono';
import { settings as devvitSettings } from '@devvit/web/server';
import { AuthorizationError, requireCurrentModerator } from '../auth/moderator';
import { validateSettingValue } from '../settings';
import type { LighthouseSettingsValues } from '../settings';

interface SettingsValidationPayload {
  name?: string;
  settingName?: string;
  key?: string;
  value?: unknown;
  settings?: LighthouseSettingsValues;
  values?: LighthouseSettingsValues;
}

export const settingsRoutes = new Hono();

settingsRoutes.post('/validate', async (c) => {
  try {
    await requireCurrentModerator();
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return c.json({ success: false, error: error.message }, 403);
    }

    throw error;
  }

  const payload: SettingsValidationPayload = await c.req
    .json<SettingsValidationPayload>()
    .catch(() => ({}));
  const name = payload.name ?? payload.settingName ?? payload.key;
  const siblingValues = payload.settings ?? payload.values ?? (await readAllSettings());
  const error = validateSettingValue(name, payload.value, siblingValues);

  return c.json(error ? { success: false, error } : { success: true }, 200);
});

async function readAllSettings(): Promise<LighthouseSettingsValues> {
  try {
    return await devvitSettings.getAll<LighthouseSettingsValues>();
  } catch {
    return {};
  }
}
