export function welcomeModmailBody(subredditName: string): string {
  const encodedSubreddit = encodeURIComponent(subredditName);

  return [
    'Thanks for installing Lighthouse.',
    '',
    'To finish setup, open the app settings for this community, choose your LLM provider, and set the encrypted llmApiKey secret from the CLI. Leave LLM review off for Sample Mode; Lighthouse will still score content with the local detector.',
    '',
    `Settings: https://developers.reddit.com/r/${encodedSubreddit}/apps/lighthouse-lh`,
    'Gemini key: https://aistudio.google.com/app/apikey',
    'Privacy notes: https://github.com/varunbhandarii/Lighthouse/blob/main/PRIVACY.md',
    'Support: https://github.com/varunbhandarii/Lighthouse/issues',
    '',
    'After the key is set, use the subreddit menu item "Lighthouse: Test connection" to confirm the provider responds. You can raise the daily budget later if the dashboard shows budget exhaustion.',
  ].join('\n');
}
