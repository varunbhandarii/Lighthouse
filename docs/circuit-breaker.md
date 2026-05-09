# Circuit Breaker Settings

The load replay finished without provider failures or breaker opens:

- Records: 1,000
- Errors: 0
- Stage 2 cache hit rate: 0.511
- P95 latency: 1.088ms
- Breaker false-opens: 0

Current production defaults:

| Setting                  |                                Value | Reason                                                                              |
| ------------------------ | -----------------------------------: | ----------------------------------------------------------------------------------- |
| Failure threshold        | 8 consecutive non-retryable failures | Avoid opening during brief provider noise while still failing over on real outages. |
| Cooldown                 |                            5 minutes | Faster recovery for demos and pilot installs after a temporary outage.              |
| Rate-limit backoff       |                250ms, 500ms, 1,000ms | 429s retry before the breaker records the provider call as failed.                  |
| Gemini timeout           |                            5 seconds | Covers normal Flash latency with room for slow responses.                           |
| Groq timeout             |                            3 seconds | Keeps fallback fast when Groq stalls.                                               |
| OpenAI/Anthropic timeout |                            8 seconds | Kept more generous for the less common paths.                                       |

The breaker counts a provider call once after retryable 429s are exhausted, not once per retry attempt. Successful retry recovery leaves the breaker closed.
