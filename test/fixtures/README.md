# Benchmark Fixture Format

The committed benchmark lives in:

- `human.jsonl`: 100 records labelled `human`
- `ai.jsonl`: 100 records labelled `ai`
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

Run validation:

```powershell
npm.cmd run benchmark:validate
```

Generate or refresh the deterministic split:

```powershell
npm.cmd run benchmark:split
```
