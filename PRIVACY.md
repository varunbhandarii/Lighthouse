# Privacy Policy

Last updated: May 23, 2026

Lighthouse is a Reddit Devvit moderation app that helps moderators review posts and comments that may be AI-generated.

## Data Lighthouse Stores

Lighthouse may store the following data in Reddit's app storage for each subreddit where it is installed:

- Reddit post and comment IDs.
- Author usernames needed for moderator review, top-offender summaries, mod notes, and audit logs.
- Submitted titles, body excerpts, and normalized text features used to explain a verdict.
- Detection scores, verdict labels, model metadata, cache metadata, costs, latency, and error states.
- Moderator feedback, dashboard metrics, calibration events, weekly digest records, and audit records.
- Subreddit app settings, including LLM provider configuration and budget settings.

LLM API keys are stored as subreddit app settings. Moderators who can manage app settings may be able to view or replace those values.

## LLM Review

When LLM review is enabled, Lighthouse may send redacted post or comment text to the configured provider for review. Lighthouse redacts usernames, subreddit names, URLs, and email-like values before sending text. The app currently supports Gemini Flash and OpenAI through the domains configured for the Devvit app.

LLM responses are cached by a SHA-256 hash of normalized content and prompt metadata to reduce repeat provider calls.

## How Data Is Used

Lighthouse uses stored data only to:

- Show moderator-facing badges, evidence panels, queues, and dashboards.
- Record moderator decisions and audit activity.
- Recommend threshold adjustments from moderator feedback.
- Send moderator digests when enabled.
- Control cost, caching, retries, and provider health.

Lighthouse does not sell data and does not use subreddit data for advertising.

## Data Retention

Lighthouse keeps moderation records and dashboard aggregates so the installed subreddit can audit decisions and calibrate thresholds. Cached LLM results use a limited TTL. Removing the app or clearing its app storage may remove stored Lighthouse data.

## Contact

For questions or removal requests, open an issue at:

https://github.com/varunbhandarii/Lighthouse/issues
