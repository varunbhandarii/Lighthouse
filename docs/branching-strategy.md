# Branching Strategy

Lighthouse uses a lightweight solo-developer flow during the hackathon.

## Branches

- `main`: always green and playtest-deployable.
- `phase-N-description`: short-lived implementation branches for larger chunks of work.

## Merges

- Keep changes small enough to review in one sitting.
- Prefer squash merges for feature branches.
- Before merging to `main`, run:

  ```powershell
  npm.cmd run format:check
  npm.cmd run typecheck
  npm.cmd run lint
  npm.cmd run test
  npm.cmd run build
  npm.cmd audit --omit=dev
  ```

## Tags

- Tag the Phase 0 acceptance commit as `v0.0.1-phase0`.
- Create the tag after Task 0.7 is complete, since Phase 0 is not fully accepted until the Redis namespace task is done.

  ```powershell
  git tag v0.0.1-phase0
  git push origin v0.0.1-phase0
  ```
