# Dashboard Layout

The Lighthouse dashboard is a single vertical custom post. It keeps the same compact mobile behavior as the evidence panel and avoids horizontal scroll on a 360px viewport.

Order:

1. Calibration banner, only when a stored recommendation needs moderator action or reports an auto-applied threshold.
2. Four headline cards: items scored 30d, items flagged 30d, mods confirmed AI, budget spent today.
3. Thirty-day stacked bar chart with confirmed AI below awaiting-feedback flags and the current threshold annotation.
4. Top offenders, expanded on desktop and collapsed to three rows on narrow screens.
5. Recent detections feed with inline feedback and evidence-panel routing.
6. System health with provider, breaker, calibration, scheduler, and app version details.

Responsive sketch:

```text
mobile
+--------------------------+
| calibration banner       |
+------------+-------------+
| scored     | flagged     |
+------------+-------------+
| confirmed  | budget      |
+--------------------------+
| 30d chart                |
+--------------------------+
| top offenders (3 + show) |
+--------------------------+
| recent detections        |
+--------------------------+
| system health            |
+--------------------------+

desktop
+----------------------------------------------------+
| calibration banner                                 |
+-----------+-----------+-----------+----------------+
| scored    | flagged   | confirmed | budget         |
+----------------------------------------------------+
| 30d chart                                          |
+----------------------------------------------------+
| top offenders                                      |
+----------------------------------------------------+
| recent detections                                  |
+----------------------------------------------------+
| system health                                      |
+----------------------------------------------------+
```
