# Phase 0 Task 0.3 - Project Scaffolding

Implemented from the current official Devvit `React` template, which is the current equivalent of the older `web-react-typescript` template named in the Phase 0 plan.

## Completed

- Scaffolded Devvit Web React/Vite/Hono app files.
- Set app name to `lighthouse` and version to `0.0.1`.
- Configured `devvit.json` with:
  - Redis permission.
  - Reddit moderator scope.
  - HTTP allow-list for Gemini, Groq, OpenAI, and Anthropic.
  - `onPostSubmit`, `onCommentSubmit`, `onAppInstall`, and `onAppUpgrade` triggers.
  - Scheduler task stub for nightly calibration.
  - Mod-only menu stubs for inspect actions and dashboard creation.
- Enabled strict TypeScript through the template project references and Phase 0 required compiler flags.
- Added the Phase 0 directory skeleton under `src/server` and `test`.
- Configured ESLint, Prettier, Vitest, and npm scripts.
- Synced Devvit dependencies to local CLI version `0.12.22`.
- Added npm overrides for patched `protobufjs` and `tmp` transitive versions; production audit is clean.

## Verification

These commands pass:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
npm.cmd run test
npm.cmd run format:check
npm.cmd audit --omit=dev
```

`devvit upload --dry-run` is not available in Devvit CLI `0.12.22`; `devvit upload --help` confirms there is no dry-run flag.

## Manual Steps

1. Choose and create the final Devvit app slug in the Reddit developer portal if `lighthouse` is already taken.
2. If the slug differs, update `devvit.json` `name` and `package.json` `name` before first upload.
3. Create the test subreddit in Task 0.4, then run:

   ```powershell
   npm.cmd run dev -- LighthouseLab
   ```

4. Use `npm.cmd`, not bare `npm`, unless you have changed the PowerShell execution policy as noted in the Task 0.2 docs.
