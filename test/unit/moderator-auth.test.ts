import { describe, expect, it } from 'vitest';
import { AuthorizationError, isUsernameModerator } from '../../src/server/auth/moderator';

describe('moderator authorization helpers', () => {
  it('matches moderator names case-insensitively', () => {
    expect(isUsernameModerator('Putrid-Surprise4851', ['putrid-surprise4851'])).toBe(true);
  });

  it('rejects missing and non-moderator users', () => {
    expect(isUsernameModerator(undefined, ['mod_a'])).toBe(false);
    expect(isUsernameModerator('reader', ['mod_a'])).toBe(false);
  });

  it('uses a consistent non-mod error message', () => {
    expect(new AuthorizationError().message).toBe('Lighthouse is for moderators only.');
  });
});
