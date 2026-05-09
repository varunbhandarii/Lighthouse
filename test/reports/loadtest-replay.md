# Load Test Replay

corpus=C:\Projects\Hackathon\Reddit\Lighthouse\test\fixtures\replay-1k.jsonl
records=1000 threshold=0.75
totalTime=0.413s itemsPerSecond=2422.09

## Metrics

| Precision | Recall |    F1 |  TP |  FP |  TN |  FN |
| --------: | -----: | ----: | --: | --: | --: | --: |
|     0.970 |  0.960 | 0.965 | 192 |   6 | 794 |   8 |

Latency: P50=0.224ms P95=1.088ms P99=1.631ms max=4.896ms
Cost: $0.000000
Cache: hits=405 misses=387 hitRate=0.511
Stages: {"SKIPPED_TOO_SHORT":50,"STAGE_1_2_CACHED":396,"STAGE_1":554}

## Corpus

labels={"human":800,"ai":200}
kinds={"comment":700,"post":300}
buckets={"short":502,"medium":296,"long":202}
traits={"below-length-gate":50,"code-block":30,"deleted-author":50,"markdown-table":30,"non-english":30}

## SLO

p95<=5000ms: PASS
p99<=8000ms: PASS
precision>=0.88: PASS
recall>=0.85: PASS
errors=0: PASS
