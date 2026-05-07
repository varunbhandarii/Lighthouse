export class AuthorizationError extends Error {
  constructor(message = 'Lighthouse is for moderators only.') {
    super(message);
    this.name = 'AuthorizationError';
  }
}

export interface CurrentModerator {
  username: string;
  subredditName: string;
}

export async function isCurrentUserModerator(): Promise<boolean> {
  return (await getCurrentModerator()) !== null;
}

export async function getCurrentModerator(): Promise<CurrentModerator | null> {
  const { reddit } = await import('@devvit/web/server');
  const username = await reddit.getCurrentUsername();
  if (!username) {
    return null;
  }

  const subreddit = await reddit.getCurrentSubreddit();
  const moderators = await subreddit.getModerators({ limit: 100 }).all();
  const isMod = isUsernameModerator(
    username,
    moderators.map((moderator) => moderator.username),
  );
  if (!isMod) {
    return null;
  }

  return { username, subredditName: subreddit.name };
}

export async function requireCurrentModerator(): Promise<CurrentModerator> {
  const moderator = await getCurrentModerator();
  if (!moderator) {
    throw new AuthorizationError();
  }

  return moderator;
}

export function isUsernameModerator(username: string | undefined, moderators: string[]): boolean {
  if (!username) {
    return false;
  }

  const normalized = username.toLowerCase();
  return moderators.some((moderator) => moderator.toLowerCase() === normalized);
}
