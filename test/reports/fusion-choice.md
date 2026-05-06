# Fusion Choice

weights=w1.0
stage2Sample=C:\Projects\Hackathon\Reddit\Lighthouse\test\reports\stage2-smoke.md
threshold=0.70 weightLlm=0.70
chosenMode=logit

## Fusion Modes

| Mode     | Precision | Recall |    F1 |  TP |  FP |  TN |  FN |
| -------- | --------: | -----: | ----: | --: | --: | --: | --: |
| weighted |     1.000 |  0.900 | 0.947 |   9 |   0 |  10 |   1 |
| logit    |     1.000 |  0.900 | 0.947 |   9 |   0 |  10 |   1 |

## Routing Defaults

thresholdLow=0.35 thresholdHigh=0.70
heldOutRecords=60 grayZone=18 grayZoneRate=0.300
stage1HumanP90=0.685 stage1AiP10=0.511
reasonCounts={"CONFIDENT_AI":20,"GRAY_ZONE":18,"CONFIDENT_HUMAN":22}

## Fused Sample

| ID    | Label | Stage 1 | Stage 2 | Weighted | Logit |
| ----- | ----- | ------: | ------: | -------: | ----: |
| a_001 | ai    |   0.884 |   0.880 |    0.881 | 0.881 |
| a_007 | ai    |   0.657 |   0.180 |    0.323 | 0.296 |
| a_008 | ai    |   0.546 |   0.880 |    0.780 | 0.810 |
| a_010 | ai    |   0.631 |   0.780 |    0.735 | 0.740 |
| a_011 | ai    |   0.681 |   0.780 |    0.750 | 0.753 |
| a_014 | ai    |   0.895 |   0.880 |    0.884 | 0.885 |
| a_016 | ai    |   0.700 |   0.780 |    0.756 | 0.758 |
| a_017 | ai    |   0.792 |   0.760 |    0.770 | 0.770 |
| a_018 | ai    |   0.640 |   0.780 |    0.738 | 0.743 |
| a_019 | ai    |   0.916 |   0.780 |    0.821 | 0.832 |
| h_004 | human |   0.315 |   0.180 |    0.220 | 0.215 |
| h_007 | human |   0.252 |   0.180 |    0.202 | 0.200 |
| h_008 | human |   0.355 |   0.180 |    0.232 | 0.224 |
| h_011 | human |   0.315 |   0.150 |    0.199 | 0.190 |
| h_012 | human |   0.211 |   0.150 |    0.168 | 0.167 |
| h_014 | human |   0.355 |   0.150 |    0.211 | 0.199 |
| h_022 | human |   0.252 |   0.150 |    0.181 | 0.176 |
| h_024 | human |   0.208 |   0.150 |    0.167 | 0.166 |
| h_025 | human |   0.252 |   0.500 |    0.426 | 0.419 |
| h_032 | human |   0.315 |   0.180 |    0.220 | 0.215 |
