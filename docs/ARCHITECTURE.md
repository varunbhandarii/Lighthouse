# Architecture

## Badge Surface

Lighthouse uses a menu-driven badge for v1. Devvit Web does not provide a stable way to
inject arbitrary UI beside native Reddit post and comment titles, and adding bot replies
would pollute threads, hit comment-rate limits, and make the app more visible to regular
community members than it needs to be.

The badge therefore appears inside Lighthouse-owned surfaces only:

- the Evidence Panel opened from `Lighthouse: Inspect`
- the Dashboard reference area used to verify confidence bands

The feed badge idea is deferred to v1.1. The v1 positioning is intentional: Lighthouse is
invisible to the community and visible to moderators when they ask for it.

Verdict data is gated server-side. Client UI never decides whether a user is allowed to
see a score; `/api/lighthouse/verdict/:contentId` returns `null` for non-moderators before
reading Redis or scoring on demand.
