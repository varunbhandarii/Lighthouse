# Lighthouse State Audit

Last updated: 2026-05-09

This pass covers the moderator-facing surfaces that App Review and judges are most likely to touch first.

| Surface        | Empty                                                                                                                                              | Loading                                                                                                   | Error                                                                                                                                  | Notes                                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Settings       | No key set leaves LLM review off and Sample Mode still scores locally. Welcome modmail links directly to settings and explains the key setup.      | Devvit settings handles save progress; validation endpoints return inline field errors.                   | Validation blocks invalid thresholds, missing LLM keys, and invalid budget/body length values.                                         | Copy now says "LLM review" and "borderline" instead of internal stage names.                               |
| Evidence panel | Missing score shows "No score yet" with a Score now action. Older cached scores explain when signal details are unavailable.                       | Panel shows skeleton rows while the score is loading. Removal reasons show a loading label while fetched. | Score load shows Try again. Removed-content style errors explain that the original may already be removed.                             | Panel copy uses score/review language for moderators.                                                      |
| Dashboard      | Fresh install shows zeros, an empty chart, "No high-confidence repeats this week. Nice work.", and "Lighthouse has not seen anything to flag yet." | Dashboard shows skeleton summary cards, widget blocks, and loading copy.                                  | Whole-dashboard load failure shows the API message and a Try again button. Widget-level operational issues are shown in System health. | Recommendation banner gives an action when calibration is ready; no banner appears before enough feedback. |
| Headline cards | Zero values render as `0` or `$0.00`; no prior-period delta appears when both current and prior values are zero.                                   | Covered by dashboard skeleton cards.                                                                      | Covered by whole-dashboard error state.                                                                                                | Currency/card values never render as `--`.                                                                 |
| Top offenders  | Empty state says there are no high-confidence repeats this week.                                                                                   | Covered by dashboard skeleton widget.                                                                     | Add-note failures show inline row status from the API response.                                                                        | Rows cap to top 3 on small screens with a show-more control.                                               |
| Recent feed    | Empty state says Lighthouse has not seen anything to flag yet.                                                                                     | Covered by dashboard skeleton widget.                                                                     | Feedback and open-panel failures preserve the row state; whole-dashboard failures show the retry card.                                 | Rows with recorded feedback replace the buttons with "Feedback recorded."                                  |

## Fresh Install Walkthrough Notes

Manual check still needed on a brand-new subreddit because subreddit creation and app installation are account-bound Reddit actions.

1. Create `r/LighthouseLab2` or another private test subreddit.
2. Install the current uploaded app build.
3. Confirm the welcome modmail links to app settings, Gemini key setup, privacy notes, and support.
4. Open settings with no key set. Leave LLM review off and confirm Sample Mode copy is clear.
5. Use `Lighthouse: Test connection` before adding a key. It should tell you to add the key first.
6. Create the dashboard from the subreddit menu. Confirm the empty dashboard uses zeros and helpful empty states.
7. Submit one ordinary post and one AI-looking post, then inspect both.
8. Open the evidence panel from the menu and confirm score, actions, and fallback messages render cleanly.

No tickets were created from this pass. The only remaining manual dependency is the fresh-subreddit walkthrough above.
