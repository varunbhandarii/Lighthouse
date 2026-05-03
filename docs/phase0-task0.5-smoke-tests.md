# Phase 0 Task 0.5 - Smoke Tests

## Implemented

- `PostSubmit` trigger smoke log.
- Redis smoke counter at `lh:smoke:postCount`.
- Temporary secret setting `testKey` in `devvit.json`.
- Settings smoke log: `[Lighthouse] testKey present: true|false`.
- Gemini HTTPS canary using `gemini-2.5-flash` and the `x-goog-api-key` header.
- Uploaded and installed `lighthouse-lh` version `0.0.2` to `r/LighthouseLab`.
- Verified `devvit settings list` shows `testKey` as a secret string setting.

## Verification Without API Key

Submit a post in `r/LighthouseLab` and watch logs:

```powershell
devvit logs LighthouseLab lighthouse-lh --show-timestamps --since 0m
```

Expected logs:

```text
[Lighthouse] PostSubmit ...
[Lighthouse] post count = <number>
[Lighthouse] testKey present: false
[Lighthouse] gemini canary skipped: testKey missing
```

## Manual Step - Add Gemini Key

Use the Devvit app settings page or CLI to set `testKey`.

CLI path:

```powershell
devvit settings set testKey
```

Paste the Gemini API key only into Devvit's secret setting prompt. Do not paste it into chat or commit it to the repo.

Then submit another post.

Expected logs:

```text
[Lighthouse] PostSubmit ...
[Lighthouse] post count = <next number>
[Lighthouse] testKey present: true
[Lighthouse] gemini canary status = 200
```

## Cleanup Before Phase 1

Remove the temporary `testKey` setting and Gemini canary call before Phase 1 starts, or replace them with the real Phase 2 `llmApiKey` settings flow.
