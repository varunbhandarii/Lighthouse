export async function isCurrentUserModerator(): Promise<boolean> {
  const { reddit } = await import('@devvit/web/server');
  const username = await reddit.getCurrentUsername();
  if (!username) {
    return false;
  }

  const subreddit = await reddit.getCurrentSubreddit();
  const moderators = await subreddit.getModerators({ limit: 100 }).all();
  return isUsernameModerator(
    username,
    moderators.map((moderator) => moderator.username),
  );
}

export function isUsernameModerator(username: string | undefined, moderators: string[]): boolean {
  if (!username) {
    return false;
  }

  const normalized = username.toLowerCase();
  return moderators.some((moderator) => moderator.toLowerCase() === normalized);
}
