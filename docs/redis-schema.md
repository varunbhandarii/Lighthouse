# Redis Schema

All Lighthouse Redis keys are reserved under the `lh:` prefix.

## Namespace Rules

- Every application-owned key must begin with `lh:`.
- Use colon-separated segments.
- Use snake-case identifiers inside a segment when a word separator is needed.
- Keep keys under 200 characters.
- Do not include whitespace, quotes, raw post bodies, raw comment bodies, or unredacted user-generated text in key names.
- Per-subreddit collections include the subreddit name as the first variable segment where the data is scoped to an installation.
- `lh:smoke:*` is reserved for temporary setup smoke tests and must not be used by production detection code.

## TTL Conventions

- Verdict objects: 90 days.
- Stage 2 LLM cache entries: 30 days.
- Recommendation dismissals: 24 hours.
- Feedback and audit collections: retained by trimming or scheduled cleanup rather than per-key TTL unless a later design requires otherwise.
- Configuration and dashboard pointers: no TTL while the app is installed.

## Reserved Key Patterns

| Key pattern                                           | Type        | Purpose                                                     |
| ----------------------------------------------------- | ----------- | ----------------------------------------------------------- |
| `lh:cfg:{sub}`                                        | Hash        | Configuration snapshot.                                     |
| `lh:cfg:{sub}:weights`                                | String/JSON | Active Stage 1 combiner weights for the subreddit.          |
| `lh:verdict:{contentId}`                              | String/JSON | Per-content verdict; TTL 90 days.                           |
| `lh:cache:{sha256}`                                   | String/JSON | LLM result cache; TTL 30 days.                              |
| `lh:metrics:{sub}:{yyyymmdd}:cache_hit`               | Counter     | Daily Stage 2 cache hit count; TTL 36 hours.                |
| `lh:metrics:{sub}:{yyyymmdd}:cache_miss`              | Counter     | Daily Stage 2 cache miss count; TTL 36 hours.               |
| `lh:metrics:{sub}:{yyyymmdd}:stage2_parse_failure`    | Counter     | Daily Stage 2 JSON parse/validation failures; TTL 36 hours. |
| `lh:metrics:{sub}:{yyyymmdd}:stage2_provider_failure` | Counter     | Daily Stage 2 provider call failures; TTL 36 hours.         |
| `lh:budget:{sub}:{yyyymmdd}`                          | Counter     | Daily Stage 2 USD spend multiplied by 1,000,000.            |
| `lh:breaker:{providerId}`                             | String/JSON | Stage 2 provider circuit-breaker state; TTL cooldown.       |
| `lh:cal:{sub}:{thr}`                                  | Hash        | Beta posterior `alpha`, `beta`, `updatedAt` per threshold.  |
| `lh:rec:{sub}`                                        | String/JSON | Latest threshold recommendation from the nightly job.       |
| `lh:rec_dismissed:{sub}`                              | String      | Dashboard recommendation dismissal; TTL 24 hours.           |
| `lh:schedule:{sub}:nightly`                           | String      | Devvit scheduler id for the nightly calibration job.        |
| `lh:scored:{sub}`                                     | Sorted Set  | Scored content IDs, with timestamp as score.                |
| `lh:fb:{sub}`                                         | Sorted Set  | Feedback events, with timestamp as score.                   |
| `lh:fb_seen:{sub}`                                    | Hash        | Per-moderator feedback dedupe fields.                       |
| `lh:flagged:{sub}`                                    | Sorted Set  | Flagged content IDs, with timestamp as score.               |
| `lh:offenders:{sub}`                                  | Sorted Set  | User to flagged-count aggregation for the last 30 days.     |
| `lh:offenders:{sub}:meta`                             | Hash        | Username, last flag, and latest content id by offender id.  |
| `lh:audit:{sub}`                                      | Sorted Set  | Append-only audit log, with timestamp as score.             |
| `lh:dashboard_post:{sub}`                             | String      | Custom Post ID of the dashboard.                            |
| `lh:smoke:postCount`                                  | Counter     | Temporary post-submit smoke counter.                        |

## Implementation Rule

Production code should import key builders from `src/server/storage/keys.ts` instead of creating Redis keys inline.
