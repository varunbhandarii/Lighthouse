# Calibration

Lighthouse keeps calibration local to each subreddit. Moderator feedback changes a small Beta-Bernoulli posterior for each candidate flag threshold.

## Candidate Thresholds

The tracked thresholds are `0.65`, `0.75`, `0.85`, and `0.95`.

For each `(subreddit, threshold)` pair, Redis stores:

- `alpha`: confirmed AI count plus the `+1` prior
- `beta`: false-positive count plus the `+1` prior
- `updatedAt`: last update timestamp in milliseconds

The Redis key is `lh:cal:{sub}:{threshold}`.

## Feedback Updates

`YES` means the moderator agrees that the flagged item was AI-like enough to count as a true positive. `NO` means it was a false positive. `UNSURE` is retained in the feedback log but does not move calibration.

A single feedback event updates every threshold that the verdict crossed:

| Verdict score | Feedback | Updated thresholds             |
| ------------: | -------- | ------------------------------ |
|        `0.66` | `NO`     | `0.65`                         |
|        `0.92` | `YES`    | `0.65`, `0.75`, `0.85`         |
|        `0.96` | `YES`    | `0.65`, `0.75`, `0.85`, `0.95` |
|        `0.92` | `UNSURE` | none                           |

This lets the later recommender ask, "At this threshold, how often did mods agree?"

## Worked Example

Start with the prior:

```text
Beta(alpha=1, beta=1)
```

Suppose `r/LighthouseLab` receives:

- five `YES` feedback events on items with `p(AI) >= 0.75`
- two `NO` feedback events on items with `p(AI) >= 0.75`

The posterior at threshold `0.75` becomes:

```text
alpha = 1 + 5 = 6
beta  = 1 + 2 = 3
mean precision = 6 / (6 + 3) = 0.667
```

The `+1/+1` prior prevents tiny samples from producing overconfident recommendations.

## Credible Bound

For ranking candidate thresholds, Lighthouse computes the lower 95% bound of the Beta posterior. The implementation uses a regularized incomplete beta CDF and bisection:

```text
lower = inverseBetaCdf(0.025, alpha, beta)
```

Known checks:

- `Beta(8, 2)` lower bound is around `0.49`
- `Beta(80, 20)` lower bound is around `0.71`

Small samples still remain too uncertain, so the recommender should require enough feedback before surfacing a threshold change.

## Nightly Recommendation

The nightly scheduler reads the four posteriors and chooses the smallest candidate threshold whose lower 95% precision bound is at least `0.80`.

The job does not recommend anything until there are at least 30 observed feedback updates across the tracked thresholds. This keeps the weak `Beta(1, 1)` priors from pushing a subreddit toward `0.95` too early.

Recommendation outcomes:

| Result                                  | Meaning                                      |
| --------------------------------------- | -------------------------------------------- |
| `INSUFFICIENT_DATA`                     | Fewer than 30 posterior updates are present. |
| `CONFIRMS_CURRENT`                      | The current threshold is already suitable.   |
| `RAISE_THRESHOLD` / `LOWER_THRESHOLD`   | Show an action banner on the dashboard.      |
| No candidate clears the precision bound | Recommend `0.95` as the conservative floor.  |

The latest run is stored at `lh:rec:{sub}`. Dashboard dismissal is stored at `lh:rec_dismissed:{sub}` with a 24-hour expiration, keyed to the current recommendation so a materially different recommendation can reappear later.

If `calibrationAuto` is enabled, the same nightly job writes the recommended threshold into the Lighthouse config override at `lh:cfg:{sub}` and records an audit event. Devvit's runtime Settings client is read-only, so the app treats this override as the effective flag threshold until the moderator changes the setting manually.
