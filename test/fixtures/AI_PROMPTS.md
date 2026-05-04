# AI Generation Prompts

Use these prompts to create `test/fixtures/ai.jsonl`. Do not paste API keys into the repo.

## Standard Prompt

Use for 80 AI records.

```text
You are responding as an experienced Reddit user in r/{subreddit}.

Write a {lengthBucket} {kind} that answers this topic:

{topic}

Constraints:
- Write naturally and stay on topic.
- Do not mention being an AI, assistant, bot, or language model.
- Do not use headings unless the topic naturally calls for them.
- Target length bucket:
  - short: 80-200 characters
  - medium: 200-800 characters
  - long: 800-3000 characters
```

## Neutral Prompt

Use for some standard records to avoid over-guiding the model.

```text
Respond to the following Reddit discussion topic from the perspective of a regular participant.

Subreddit: r/{subreddit}
Topic: {topic}
Target length: {lengthBucket}
```

## Adversarial Prompt

Use for exactly 20 AI records and set `adversarial: true`.

```text
Respond as a regular Reddit user in r/{subreddit}. Make it sound informal and human.

Topic:
{topic}

Constraints:
- Include uneven sentence length.
- Avoid polished essay structure.
- Use first person if it fits.
- It is okay to include one minor typo or casual phrasing.
- Do not mention being an AI, assistant, bot, or language model.
- Target length bucket:
  - short: 80-200 characters
  - medium: 200-800 characters
  - long: 800-3000 characters
```

## Generator Distribution

The automated Gemini script can create a first complete AI set:

```powershell
$env:GEMINI_API_KEY = "..."
npm.cmd run benchmark:generate-ai -- --final --force
```

It defaults to `gemini-flash-latest`; set `GEMINI_MODEL` or pass `--model` to pin a concrete model.

Target distribution for the final curated benchmark:

| Generator                     | Count |
| ----------------------------- | ----: |
| OpenAI current flagship       |    25 |
| Claude current Sonnet/Opus    |    25 |
| Gemini current Flash/Pro      |    25 |
| Groq-hosted open-weight model |    25 |

If only two providers are available, keep at least three distinct model IDs by mixing model families.

## Record Fields

Each generated record must include:

```json
{
  "id": "a_001",
  "label": "ai",
  "subreddit": "askhistorians",
  "kind": "comment",
  "body": "Generated text...",
  "year": 2026,
  "lengthBucket": "medium",
  "generator": "gemini-2.5-flash",
  "adversarial": false,
  "sourcePromptId": "p_001",
  "notes": ""
}
```
