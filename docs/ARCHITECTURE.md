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

## Menu Routing

Moderator navigation is handled by three Devvit menu items:

- `Lighthouse: Inspect` on posts
- `Lighthouse: Inspect` on comments
- `Create Lighthouse Dashboard` on the subreddit

Inspect actions create a Lighthouse custom post for the selected `t3_` post or `t1_`
comment and pass the target ID through custom post metadata. The dashboard action is
idempotent per subreddit via `lh:dashboard_post:{sub}`; if the stored post still exists,
the menu navigates back to it, otherwise it creates and stores a replacement.

## Panel Actions

Evidence Panel actions are server-backed:

- Yes / No / Unsure writes one feedback event to `lh:fb:{sub}` and dedupes repeat clicks
  in `lh:fb_seen:{sub}`.
- Apply removal reason loads the subreddit's existing removal reasons, sorts AI-related
  reasons first, confirms the removal, removes the original item, and attaches a native
  Reddit removal note.
- Undo approves the same post or comment again through Reddit's native moderation API.
- Add mod note writes a native Reddit user mod note linked to the original content ID.

Every action endpoint checks moderator status before reading verdict data or writing to
Reddit/Redis. The client only handles button state and confirmation UI.
