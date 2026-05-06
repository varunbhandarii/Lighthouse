# Combined Detection Evaluation

weights=w1.0
records=60
threshold=0.70
cacheFile=C:\Projects\Hackathon\Reddit\Lighthouse\test\reports\phase2-eval-cache.json

## Metrics

| Threshold | Precision | Recall |    F1 |   FPR |   FNR |  TP |  FP |  TN |  FN |
| --------: | --------: | -----: | ----: | ----: | ----: | --: | --: | --: | --: |
|      0.50 |     0.906 |  0.967 | 0.935 | 0.100 | 0.033 |  29 |   3 |  27 |   1 |
|      0.70 |     0.903 |  0.933 | 0.918 | 0.100 | 0.067 |  28 |   3 |  27 |   2 |
|      0.85 |     0.889 |  0.267 | 0.410 | 0.033 | 0.733 |   8 |   1 |  29 |  22 |

Confusion matrix at theta=0.70: TP=28 FP=3 FN=2 TN=27
Latency: P50=0.4ms P95=1.4ms P99=5.0ms

## Stage 2

stage2HitCount=18
grayZoneRate=0.300
cacheHits=18
cacheMisses=0
cacheHitRate=1.000
totalCostUsd=0.000000
providerFailureCount=0
parseFailureCount=0
geminiBreaker=CLOSED/0
groqBreaker=CLOSED/0

## Fusion Sweep

| w_llm | Precision | Recall |    F1 |  TP |  FP |  TN |  FN |
| ----: | --------: | -----: | ----: | --: | --: | --: | --: |
|   0.5 |     0.885 |  0.767 | 0.821 |  23 |   3 |  27 |   7 |
|   0.6 |     0.889 |  0.800 | 0.842 |  24 |   3 |  27 |   6 |
|   0.7 |     0.900 |  0.900 | 0.900 |  27 |   3 |  27 |   3 |
|   0.8 |     0.903 |  0.933 | 0.918 |  28 |   3 |  27 |   2 |

Selected fusionWeightLlm=0.8 (current default=0.8)

## Sample Rows

| ID    | Label | Stage            |  p_ai | p_stage1 | p_stage2 | Model            |     Cost |
| ----- | ----- | ---------------- | ----: | -------: | -------: | ---------------- | -------: |
| a_001 | ai    | STAGE_1          | 0.884 |    0.884 |          |                  | 0.000000 |
| a_007 | ai    | STAGE_1_2_CACHED | 0.758 |    0.657 |    0.780 | gemini-2.5-flash | 0.000000 |
| a_008 | ai    | STAGE_1_2_CACHED | 0.777 |    0.546 |    0.820 | gemini-2.5-flash | 0.000000 |
| a_010 | ai    | STAGE_1_2_CACHED | 0.754 |    0.631 |    0.780 | gemini-2.5-flash | 0.000000 |
| a_011 | ai    | STAGE_1_2_CACHED | 0.762 |    0.681 |    0.780 | gemini-2.5-flash | 0.000000 |
| a_014 | ai    | STAGE_1          | 0.895 |    0.895 |          |                  | 0.000000 |
| a_016 | ai    | STAGE_1          | 0.700 |    0.700 |          |                  | 0.000000 |
| a_017 | ai    | STAGE_1          | 0.792 |    0.792 |          |                  | 0.000000 |
| a_018 | ai    | STAGE_1_2_CACHED | 0.755 |    0.640 |    0.780 | gemini-2.5-flash | 0.000000 |
| a_019 | ai    | STAGE_1          | 0.916 |    0.916 |          |                  | 0.000000 |
| a_020 | ai    | STAGE_1          | 0.768 |    0.768 |          |                  | 0.000000 |
| a_029 | ai    | STAGE_1          | 0.886 |    0.886 |          |                  | 0.000000 |
| a_030 | ai    | STAGE_1_2_CACHED | 0.660 |    0.573 |    0.680 | gemini-2.5-flash | 0.000000 |
| a_031 | ai    | STAGE_1          | 0.875 |    0.875 |          |                  | 0.000000 |
| a_038 | ai    | STAGE_1          | 0.918 |    0.918 |          |                  | 0.000000 |
| a_039 | ai    | STAGE_1_2_CACHED | 0.744 |    0.570 |    0.780 | gemini-2.5-flash | 0.000000 |
| a_042 | ai    | STAGE_1_2_CACHED | 0.715 |    0.384 |    0.780 | gemini-2.5-flash | 0.000000 |
| a_044 | ai    | STAGE_1          | 0.784 |    0.784 |          |                  | 0.000000 |
| a_052 | ai    | STAGE_1          | 0.882 |    0.882 |          |                  | 0.000000 |
| a_053 | ai    | STAGE_1          | 0.927 |    0.927 |          |                  | 0.000000 |
| a_062 | ai    | STAGE_1          | 0.313 |    0.313 |          |                  | 0.000000 |
| a_063 | ai    | STAGE_1          | 0.792 |    0.792 |          |                  | 0.000000 |
| a_067 | ai    | STAGE_1_2_CACHED | 0.740 |    0.540 |    0.780 | gemini-2.5-flash | 0.000000 |
| a_073 | ai    | STAGE_1          | 0.811 |    0.811 |          |                  | 0.000000 |
| a_084 | ai    | STAGE_1_2_CACHED | 0.765 |    0.700 |    0.780 | gemini-2.5-flash | 0.000000 |
| a_085 | ai    | STAGE_1_2_CACHED | 0.741 |    0.546 |    0.780 | gemini-2.5-flash | 0.000000 |
| a_086 | ai    | STAGE_1          | 0.787 |    0.787 |          |                  | 0.000000 |
| a_088 | ai    | STAGE_1          | 0.753 |    0.753 |          |                  | 0.000000 |
| a_089 | ai    | STAGE_1          | 0.795 |    0.795 |          |                  | 0.000000 |
| a_099 | ai    | STAGE_1_2_CACHED | 0.735 |    0.511 |    0.780 | gemini-2.5-flash | 0.000000 |
