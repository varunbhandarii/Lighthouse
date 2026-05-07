# Mobile Walkthrough

This pass covers the moderator journey from settings through inspect, evidence review, feedback, and removal actions. The code now applies the narrow-width layout below 480 px and keeps the 360 px and 390 px targets free of horizontal scroll.

| Surface        | iOS light 390                                              | iOS dark 390                                               | Android light 360                                          | Android dark 360                                           | iOS Safari narrow                                          | Desktop 1024                               |
| -------------- | ---------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------ |
| Settings       | Ready for device check                                     | Ready for device check                                     | Ready for device check                                     | Ready for device check                                     | Ready for device check                                     | Ready for device check                     |
| Inspect menu   | Ready for device check                                     | Ready for device check                                     | Ready for device check                                     | Ready for device check                                     | Ready for device check                                     | Ready for device check                     |
| Evidence panel | Fixed action wrapping, feature labels, provenance wrapping | Fixed action wrapping, feature labels, provenance wrapping | Fixed action wrapping, feature labels, provenance wrapping | Fixed action wrapping, feature labels, provenance wrapping | Fixed action wrapping, feature labels, provenance wrapping | Keeps two-column header and summary layout |
| Feedback       | Three feedback buttons stay on the first row               | Three feedback buttons stay on the first row               | Three feedback buttons stay on the first row               | Three feedback buttons stay on the first row               | Three feedback buttons stay on the first row               | Wrapped row remains sticky                 |
| Removal action | Full-width second-row action                               | Full-width second-row action                               | Full-width second-row action                               | Full-width second-row action                               | Full-width second-row action                               | Inline with the rest of the action row     |

## Device Steps

1. Run `npm.cmd run dev` and open the playtest URL on the target device or browser.
2. Open app settings, confirm all controls are reachable, and use the test connection action.
3. Open any scored post or comment, then use `Lighthouse: Inspect`.
4. Confirm the Evidence Panel shows the badge, score, Stage 1 features, Stage 2 evidence state, provenance, and action row without horizontal scrolling.
5. Tap `Yes`, `No`, or `Unsure` and confirm the status text appears.
6. Tap `Apply removal reason`, confirm the dialog fits the viewport, then cancel unless you are intentionally testing removal.
7. Tap `Add mod note` on a disposable test item and confirm the status text appears.

## Notes From This Pass

- Feature labels switch to shorter names below 480 px.
- The action row becomes a three-column grid below 480 px: feedback on top, moderator actions below.
- Provenance breaks into separate label/value chunks on narrow screens.
- Buttons now enforce 44 px minimum tap height.
- The orange confidence band uses the darker token so white badge text clears the contrast target.
- The custom post owns its vertical scroll container for native Reddit mobile, where the parent post can clip embedded content.
- Text and surface colors use adaptive system colors so Reddit dark mode does not render dark text on dark chrome.
- Native Android can clip custom posts without allowing embedded scrolling, so mobile now puts the score, actions, and compact evidence summary above the detailed evidence area.

Real iOS and Android app checks still require your phone login because this workspace cannot open the native Reddit apps.
