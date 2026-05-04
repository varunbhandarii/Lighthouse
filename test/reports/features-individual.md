# Individual Feature Report

Generated from the 140-item train split in `test/fixtures/split.json`.

Features with AUC >= 0.60: **8 / 11**

| Feature                      | Weight | AUC-ROC | Human Mean | AI Mean | Best Threshold | Best F1 |
| ---------------------------- | -----: | ------: | ---------: | ------: | -------------: | ------: |
| `banal_phrase_density`       |   0.20 |   0.500 |      0.043 |   0.045 |          0.039 |   0.667 |
| `em_dash_density`            |   0.10 |   0.622 |      0.368 |   0.509 |          0.047 |   0.667 |
| `smart_quote_ratio`          |   0.05 |   0.540 |      0.300 |   0.356 |          0.000 |   0.667 |
| `list_formatting_ratio`      |   0.05 |   0.813 |      0.250 |   0.618 |          0.500 |   0.832 |
| `sentence_length_variance`   |   0.15 |   0.692 |      0.435 |   0.494 |          0.471 |   0.767 |
| `paragraph_parallelism`      |   0.10 |   0.782 |      0.204 |   0.606 |          0.500 |   0.832 |
| `conclusion_marker_presence` |   0.05 |   0.500 |      0.000 |   0.000 |          0.000 |   0.667 |
| `hedging_adverbs`            |   0.05 |   0.636 |      0.076 |   0.211 |          0.047 |   0.667 |
| `vocabulary_banality`        |   0.10 |   0.635 |      0.475 |   0.526 |          0.452 |   0.719 |
| `lack_of_personal_markers`   |   0.10 |   0.638 |      0.358 |   0.527 |          0.200 |   0.710 |
| `spelling_error_rate`        |   0.05 |   0.704 |      0.455 |   0.510 |          0.451 |   0.735 |

AUC treats higher feature scores as more AI-like.
