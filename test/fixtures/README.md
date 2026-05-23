# Benchmark Fixture Format

The committed benchmark lives in:

- `human.jsonl`: 100 records labeled `human`
- `ai.jsonl`: 100 records labeled `ai`
- `split.json`: deterministic train/test split
- `REVIEW.md`: manual review notes and length-balance summary

Each line in `human.jsonl` and `ai.jsonl` is one JSON object.

## Human Record

```json
{
  "id": "h_001",
  "label": "human",
  "subreddit": "askhistorians",
  "kind": "comment",
  "body": "Verbatim benchmark text...",
  "year": 2019,
  "lengthBucket": "medium",
  "sourceUrl": "https://www.reddit.com/r/AskHistorians/comments/...",
  "notes": ""
}
```

## AI Record

```json
{
  "id": "a_001",
  "label": "ai",
  "subreddit": "changemyview",
  "kind": "post",
  "body": "Generated benchmark text...",
  "year": 2026,
  "lengthBucket": "long",
  "generator": "gemini-2.5-flash",
  "adversarial": false,
  "sourcePromptId": "p_001",
  "notes": ""
}
```

## Validation

Run validation:

```powershell
npm.cmd run benchmark:validate
```

Generate or refresh the deterministic split:

```powershell
npm.cmd run benchmark:split
```

## Automated Collection

Fetch human candidates from Reddit:

```powershell
$env:REDDIT_CLIENT_ID = "..."
$env:REDDIT_CLIENT_SECRET = "..."
$env:REDDIT_USER_AGENT = "LighthouseBenchmark/0.1 by u/your_username"
npm.cmd run benchmark:fetch-human
```

The default output is `human.candidates.jsonl`, which is ignored by Git. Review the candidates before writing the final fixture:

```powershell
npm.cmd run benchmark:select-human
```

The fetch script targets public posts before November 2022, then pulls comments from those posts. Reddit search for old content can be incomplete, so rerun with a larger window if the final script cannot select all 100 examples:

```powershell
npm.cmd run benchmark:fetch-human -- --max-posts-per-subreddit 250 --delay-ms 1000 --final
```

By default, the fetcher uses subreddit listing pages because Reddit timestamp search is inconsistent for old content. Add `--search` only if you want it to try the timestamp search path after listing pages:

```powershell
npm.cmd run benchmark:fetch-human -- --listing-pages 20 --search --final
```

Generate AI examples with Gemini:

```powershell
$env:GEMINI_API_KEY = "..."
npm.cmd run benchmark:generate-ai -- --dry-run
npm.cmd run benchmark:generate-ai -- --final --force
```

The generator defaults to `gemini-flash-latest` so it follows Google's current Flash alias. Pin a model when you need reproducible runs:

```powershell
$env:GEMINI_MODEL = "gemini-2.5-flash"
npm.cmd run benchmark:generate-ai -- --final --force
```
