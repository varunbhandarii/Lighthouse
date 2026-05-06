# Fault Injection Drill

subreddit=LighthouseLab
date=2026-05-06T12:00:00.000Z

## Summary

| Drill                   | Result | Key Checks                                                                                                                                                                                                               |
| ----------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Provider outage         | PASS   | Gemini breaker opens after 5 failures<br>Sixth call short-circuits Gemini and uses Groq<br>Fallback verdicts are persisted with model=llama-3.3-70b-versatile<br>Breaker closes after a successful half-open Gemini call |
| Budget exhaustion       | PASS   | Tiny daily budget allows an initial Stage 2 call<br>Later gray-zone items are tagged BUDGET_EXHAUSTED<br>Provider is not called after the budget guard trips<br>A new UTC day resumes Stage 2 calls                      |
| Bad JSON response       | PASS   | Malformed provider response retries exactly once<br>Retry prompt includes the JSON-only directive suffix<br>Second failure returns STAGE_2_DEGRADED<br>Parse-failure counter increments                                  |
| Cache poisoning attempt | PASS   | Malformed cache value returns null<br>Cache miss does not throw<br>Next Stage 2 read repopulates the cache<br>Repopulated entry parses on the next read                                                                  |

## Details

### Provider outage

| Field                | Value            |
| -------------------- | ---------------- |
| geminiAttempts       | 5                |
| groqAttempts         | 6                |
| fallbackVerdicts     | 6                |
| breakerAfterFailures | OPEN/5           |
| recoveryModel        | gemini-2.5-flash |
| breakerAfterRecovery | CLOSED/0         |

### Budget exhaustion

| Field                  | Value     |
| ---------------------- | --------- |
| successes              | 1         |
| exhausted              | 4         |
| providerCalls          | 2         |
| dayOneBudgetMicrocents | 6000      |
| nextDayStage           | STAGE_1_2 |

### Bad JSON response

| Field             | Value            |
| ----------------- | ---------------- |
| providerCalls     | 2                |
| retryHasDirective | true             |
| finalStage        | STAGE_2_DEGRADED |
| parseFailures     | 2                |

### Cache poisoning attempt

| Field         | Value     |
| ------------- | --------- |
| poisonedRead  | null      |
| providerCalls | 1         |
| finalStage    | STAGE_1_2 |
| healedRead    | hit       |
