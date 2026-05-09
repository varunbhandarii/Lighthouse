# End-to-End Validation

Use this runbook after a fresh playtest install or after deploying a new build to the test subreddit.

## Automated Checks

Run the local seed dry run:

```powershell
npm.cmd run validation:seed-feedback -- --sub LighthouseLab --count 80
```

This writes `test/reports/feedback-seed-report.json` and confirms the seed packet produces at least 60 posterior updates in the same storage paths used by the app. To write the data into Devvit Redis, use the subreddit moderator menu item `Lighthouse: Seed feedback`.

## Live Walk

1. Start playtest with `npm.cmd run dev`.
2. Open the playtest URL and refresh the subreddit.
3. Confirm settings include an LLM key and `Digest - Weekly modmail` is enabled.
4. Submit mixed posts from the held-out set, or run `Seed Lighthouse Live Test`.
5. Check Devvit logs for verdict persistence.
6. Open `Lighthouse: Inspect` on a high-confidence item and click `Yes`.
7. Open `Lighthouse: Inspect` on a borderline item and click `Unsure`.
8. Run `Lighthouse: Seed feedback`.
9. Run `Lighthouse: Recompute threshold`.
10. Open the dashboard and verify headline cards, chart, top offenders, recent detections, system health, and audit activity are populated.
11. If the calibration banner appears, click `Apply` and verify the flag threshold changes.
12. Run `Lighthouse: Send weekly digest` and verify modmail arrives.
13. Run `Lighthouse: Send weekly digest` again; it should skip because one was sent recently.

The audit log should have at least 80 entries after the seeded feedback plus manual actions.
