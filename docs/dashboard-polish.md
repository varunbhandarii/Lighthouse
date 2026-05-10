# Dashboard Polish Notes

Last updated: 2026-05-09

This pass covers the dashboard widgets most likely to appear in the demo video.

## Viewport Checklist

|  Width | Expected layout                                                                                                             |
| -----: | --------------------------------------------------------------------------------------------------------------------------- |
|  320px | Headline cards stack one per row. Top-offender rows use two lines with short usernames. Feed actions sit below the excerpt. |
|  360px | Headline cards stack one per row. Chart labels show every fifth day. Buttons stay inside cards.                             |
|  390px | Headline cards use two columns. Top-offender rows keep timestamp and actions on the second line.                            |
|  480px | Top-offender rows switch to the compact two-line layout at the edge case width.                                             |
|  768px | Dashboard pair stacks into full-width widgets; feed rows keep actions readable.                                             |
| 1024px | Dashboard uses the dense desktop grid with no clipped buttons or row collisions.                                            |

## Changes Checked

- Top-offender rows now have 12px vertical spacing, row separators after the first row, fixed action-button widths, and a short username label on narrow screens.
- Headline cards keep four columns on wider screens, switch to two columns below 540px, and stack only on very narrow screens.
- The daily chart now renders date ticks and hides non-major ticks below 540px.
- Recent detections stack feedback buttons under the excerpt when horizontal space gets tight.
- System health groups Provider/Status separately from the remaining provenance details.
- The threshold recommendation banner now has a visual signal icon, stronger headline, accent Apply button, text-style Not now action, fade-in animation, and success toast copy.

## Manual Screenshot Pass

After uploading and installing the current build, open the Lighthouse dashboard and capture these widths: 320, 360, 390, 480, 768, and 1024px. Confirm there is no horizontal clipping, no mid-word button wrapping, and no overlapped card borders.
