# Mobile pass round 2

The flow under test is: Lighthouse custom post opens in Reddit mobile or sh.reddit.com -> moderator reviews the dashboard or evidence panel -> critical controls are reachable without relying on embedded-post scrolling.

## Matrix

| Cell                                | Surface walked                      | Notes                                                                                                                                       |
| ----------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| iOS Reddit, light, 390 px           | Dashboard, Evidence panel, Settings | Live device check required after upload. Local 390 px render keeps recommendation, headline cards, and chart visible in the first viewport. |
| iOS Reddit, dark, 390 px            | Dashboard, Evidence panel, Settings | Live device check required after upload. CSS uses system color scheme variables for the same compact layout.                                |
| Android Reddit, light, 360 px       | Dashboard, Evidence panel, Settings | Local 360 px render keeps dashboard widgets stacked, with two-line offender rows and 44 px targets.                                         |
| Android Reddit, dark, 360 px        | Dashboard, Evidence panel, Settings | Live device check required after upload. Same hit-area rules apply under dark color variables.                                              |
| sh.reddit.com on iOS Safari, narrow | Dashboard, Evidence panel           | Local Playwright narrow render checks the web custom post surface.                                                                          |
| sh.reddit.com desktop, 1024 px      | Dashboard                           | Local Playwright 1024 px render checks the dense dashboard layout.                                                                          |

## Changes From The Walk

- Evidence panel keeps the score and moderation actions before the detailed evidence sections on narrow screens.
- Narrow evidence panels now expose a `Show full evidence` expander so details are still reachable in-place.
- Dashboard action buttons, offender controls, feedback buttons, and calibration actions have 44 px minimum hit areas.
- Dashboard remains compact at 360-390 px: recommendation, headline cards, and the first time-series row render before the lower dashboard sections.
- Devvit settings controls are native Reddit controls; their hit areas must be confirmed in the live installed app.

## Local Verification

- Built custom post checked at 360 px, 390 px, and 1024 px with Playwright.
- Light and dark color schemes were rendered for dashboard and evidence panel.
- Evidence panel tap targets measured at 44 px for `Yes`, `No`, `Unsure`, `Apply removal reason`, and `Add mod note`.
- Dashboard tap targets measured at 44 px for calibration actions, top-offender actions, recent-feed feedback, and permalink controls.
- `Show full evidence` changes the panel to expanded state and keeps the local signal list reachable.
- Browser console produced no errors during the dashboard or evidence-panel checks.

## Manual Device Check

1. Upload the current build and open the installed app on r/LighthouseLab.
2. On Android Reddit at 360 px equivalent, open the dashboard in light and dark mode. Confirm the recommendation, four headline cards, and first chart row are visible without scrolling inside the embedded post.
3. Open an evidence panel from `Lighthouse: Inspect`. Confirm score plus `Yes`, `No`, `Unsure`, removal reason, mod note, and dismiss controls are visible before details.
4. Tap `Show full evidence`; confirm details expand in-place and the post can still be scrolled normally.
5. Repeat the same checks on iOS Reddit at 390 px equivalent and on sh.reddit.com Safari.
