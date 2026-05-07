# Authorization Audit

This audit covers the server routes that can expose moderator-only Lighthouse data or
perform moderator-only actions.

## Sensitive Endpoints

| Route                                         | Data or action                                              | Guard                                                                                   |
| --------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `GET /api/lighthouse/verdict/:contentId`      | Verdict score, evidence, author metadata, on-demand scoring | `getCurrentModerator()` returns `null` response for non-mods before Redis/content reads |
| `POST /api/lighthouse/actions/feedback`       | Feedback write to `lh:fb:{sub}` and `lh:fb_seen:{sub}`      | `requireCurrentModerator()`                                                             |
| `GET /api/lighthouse/actions/removal-reasons` | Subreddit removal reason list                               | `requireCurrentModerator()`                                                             |
| `POST /api/lighthouse/actions/remove`         | Native Reddit remove and removal note                       | `requireCurrentModerator()`                                                             |
| `POST /api/lighthouse/actions/approve`        | Native Reddit approve undo                                  | `requireCurrentModerator()`                                                             |
| `POST /api/lighthouse/actions/mod-note`       | Native Reddit user mod note                                 | `requireCurrentModerator()`                                                             |
| `POST /internal/menu/create-dashboard`        | Dashboard custom post creation and dashboard key write      | `requireCurrentModerator()`                                                             |
| `POST /internal/menu/inspect`                 | Evidence Panel custom post creation                         | `requireCurrentModerator()`                                                             |
| `POST /internal/menu/test-connection`         | Reads configured LLM key and calls provider                 | `requireCurrentModerator()`                                                             |
| `POST /internal/menu/seed-live-test`          | Creates seeded test posts                                   | `requireCurrentModerator()`                                                             |
| `POST /internal/settings/validate`            | Reads sibling settings for validation                       | `requireCurrentModerator()`                                                             |

## Non-Sensitive or System-Only Routes

| Route                                                                       | Reason                                                                                                           |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `GET /api/lighthouse/init`                                                  | Returns custom post routing metadata only; verdict data is fetched separately through the guarded verdict route. |
| Legacy counter routes under `/api/init`, `/api/increment`, `/api/decrement` | Devvit scaffold leftovers; no Lighthouse verdict/settings/mod data.                                              |
| Trigger and scheduler routes                                                | Invoked by Devvit system events, not user menu/custom-post RPCs.                                                 |

## Manual Non-Mod Test

1. Log into a second Reddit account that is not a moderator of `r/LighthouseLab`.
2. Open an existing Lighthouse review custom post URL.
3. Confirm the panel shows no verdict details and no score/evidence is visible.
4. Try direct action endpoints from the browser session if available; they should return
   `403` with `Lighthouse is for moderators only.` and should not create Redis writes.
5. Confirm subreddit/post/comment menu items are absent for the non-mod account. If a stale
   client still calls one, the endpoint returns the same moderator-only toast.
