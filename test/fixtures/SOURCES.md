# Benchmark Sources

The benchmark uses three text-heavy Reddit communities with different writing registers.

| Subreddit             | Register                            | Why it is included                                                                   |
| --------------------- | ----------------------------------- | ------------------------------------------------------------------------------------ |
| `AskHistorians`       | Formal long-form exposition         | Tests whether the detector can handle polished human prose without over-flagging it. |
| `changemyview`        | Argumentative personal writing      | Adds structured reasoning, disagreement, hedging, and first-person explanation.      |
| `relationship_advice` | Conversational first-person writing | Adds emotional, informal, and unevenly edited prose.                                 |

## Human Collection Rules

- Use posts and comments dated before November 30, 2022.
- Prefer 2018-2021 items to leave margin before the GPT-3.5 launch.
- Exclude deleted, removed, bot, moderator-template, and AutoModerator content.
- Exclude comments that are mostly quotes, links, code, tables, or copied article text.
- Store only the text needed for benchmark evaluation.
- Record the original permalink in `sourceUrl` for auditability.

Use `npm.cmd run benchmark:fetch-human` to collect review candidates from the three source subreddits. The script uses Reddit OAuth when `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET` are set, and falls back to public JSON endpoints otherwise. Set a descriptive `REDDIT_USER_AGENT` before running it. The default collector uses subreddit listing pages first; pass `--search` only when you also want to try Reddit timestamp search.

## AI Generation Rules

- Mirror the human sample distribution by subreddit, kind, and length bucket.
- Generate responses to the same general prompt/topic, not caricatures of Reddit comments.
- Use at least three generators; target four where keys are available.
- Mark exactly 20 AI samples as `adversarial: true`.
- Exclude refusals and any text that says it is AI-generated.

## Distribution Targets

| Class | Total | Short | Medium | Long |
| ----- | ----: | ----: | -----: | ---: |
| human |   100 |    30 |     40 |   30 |
| ai    |   100 |    30 |     40 |   30 |

Length buckets:

- `short`: 80-200 characters
- `medium`: 200-800 characters
- `long`: 800-3000 characters

Kind mix target per class:

- Posts: about 30
- Comments: about 70
