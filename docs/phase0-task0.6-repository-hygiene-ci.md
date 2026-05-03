# Phase 0 Task 0.6 - Repository Hygiene and CI

## Implemented

- Hardened `.gitignore` for dependencies, build outputs, Devvit local files, environment files, logs, coverage, local helper binaries, and editor noise.
- Added GitHub Actions workflow at `.github/workflows/ci.yml`.
- CI runs on push and pull request with Node.js 22 and npm caching.
- CI jobs:
  - Typecheck: `npm run typecheck`
  - Lint: `npm run lint`
  - Test: `npm run test`
  - Build: `npm run build`
- Expanded `README.md` into the Phase 0 six-section skeleton:
  - Lighthouse
  - Problem
  - How it works
  - Install
  - Development setup
  - License
- Documented the branching model in `docs/branching-strategy.md`.

## Local Verification

Run:

```powershell
npm.cmd run format:check
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
npm.cmd audit --omit=dev
```

## Manual Steps

1. Commit the Phase 0 scaffold and hygiene work once local checks pass.
2. Push `main` to GitHub.
3. Confirm the GitHub Actions run is green.
4. Create `v0.0.1-phase0` after Task 0.7 is complete, not before.
