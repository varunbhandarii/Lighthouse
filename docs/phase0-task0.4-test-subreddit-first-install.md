# Phase 0 Task 0.4 - Test Subreddit and First Install

## Current Status

- Local scaffold builds successfully with `npm.cmd run build`.
- Devvit CLI is authenticated as `u/Putrid-Surprise4851`.
- Existing Devvit apps listed for this account: `pixel-defense`, `pixel-canvas-def`.
- Devvit app slug created: `lighthouse-lh`.
- Existing scaffold is bound to `lighthouse-lh` via `devvit init`.
- Uploaded app version: `0.0.1`.
- Installed to `r/LighthouseLab`.
- Short playtest attempt installed playtest version `0.0.1.2`.

## Manual Step 1 - Create the Test Subreddit

1. Open <https://www.reddit.com/subreddits/create>.
2. Sign in as `u/Putrid-Surprise4851`.
3. Create a community:
   - Name: `LighthouseLab` if available.
   - Type: Private.
   - Description: `Development sandbox for the Lighthouse Devvit app.`
4. Submit a quick self-text post titled `hello`.

Acceptance: you can post to `r/LighthouseLab`, and you are the moderator.

## Manual Step 2 - Seed Test Content

Create at least:

- 3 text posts:
  - Short: `hello`
  - Medium: one paragraph describing a fictional moderation problem.
  - Long: 4-6 paragraphs of mixed natural writing.
- 2 link posts to harmless public URLs.
- 5 comments spread across those posts.

Acceptance: the subreddit has enough content to exercise post/comment triggers.

## Manual Step 3 - Create the Devvit App Slug

Done. The app slug is `lighthouse-lh`.

Acceptance: `devvit list apps` shows `lighthouse-lh`.

## CLI Step - Upload, Install, Playtest

After the subreddit and app slug exist, this helper can be used:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\phase0-first-install.ps1 -Subreddit LighthouseLab
```

The app slug is `lighthouse-lh`, so pass it explicitly during install:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\phase0-first-install.ps1 -Subreddit LighthouseLab -App lighthouse-lh
```

The script runs:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
devvit upload --copy-paste --verbose
devvit install LighthouseLab
devvit playtest LighthouseLab --show-timestamps
```

## Acceptance Checks

1. Done: `devvit list apps` shows `lighthouse-lh`.
2. Done: `devvit install LighthouseLab lighthouse-lh@0.0.1` completed successfully.
3. Done: short `devvit playtest LighthouseLab` attempt installed playtest version `0.0.1.2`.
4. Manual check still needed: submit a new post in `r/LighthouseLab` and confirm a `[Lighthouse] PostSubmit` log line.
5. Manual check still needed: submit a new comment and confirm a `[Lighthouse] CommentSubmit` log line.

## Useful Commands

```powershell
devvit list apps
devvit list installs LighthouseLab
devvit logs LighthouseLab --show-timestamps --since 5m
devvit playtest LighthouseLab --show-timestamps
```

For trigger verification, keep this running in a terminal while submitting a post/comment:

```powershell
devvit logs LighthouseLab lighthouse-lh --show-timestamps --since 0m
```
