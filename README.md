# Lighthouse

Lighthouse is a Reddit Devvit mod tool that gives moderators explainable signals when new posts or comments look AI-generated.

## Problem

Moderators increasingly review polished, generic, and repeated text that may be AI-generated, but most communities do not want automatic removals or opaque classifier scores. Lighthouse is built as an advisory tool: it detects suspicious language patterns, explains the evidence, and leaves final action with the mod team.

## How It Works

The planned system scores submitted posts and comments in two stages. Stage 1 is a deterministic TypeScript classifier based on linguistic features from the SRS. Stage 2, added later, sends only redacted gray-zone content to a moderator-configured LLM provider with caching and hard budget limits.

Current Phase 0 status:

- Devvit Web React scaffold is installed.
- `PostSubmit` and `CommentSubmit` triggers are live on `r/LighthouseLab`.
- Redis, secret settings, and outbound Gemini HTTPS smoke tests pass.
- CI, linting, formatting, typecheck, build, and test commands are configured.

## Install

The development app slug is `lighthouse-lh`.

The app is currently installed on the private test subreddit `r/LighthouseLab`. Public installation and App Directory submission are intentionally deferred until the later hackathon phases.

## Development Setup

Prerequisites:

- Node.js 22+
- npm 10+
- Devvit CLI authenticated with `devvit login`
- Access to the `lighthouse-lh` Devvit app and `r/LighthouseLab`

Install dependencies:

```powershell
npm.cmd install
```

Run the local CI-equivalent checks:

```powershell
npm.cmd run format:check
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
npm.cmd audit --omit=dev
```

Start the Devvit playtest loop:

```powershell
npm.cmd run dev -- LighthouseLab
```

Stream logs:

```powershell
devvit logs LighthouseLab lighthouse-lh --show-timestamps --since 0m
```

Useful commands:

- `npm.cmd run dev`: start `devvit playtest`
- `npm.cmd run build`: build client and server bundles
- `npm.cmd run typecheck`: run TypeScript project references
- `npm.cmd run lint`: lint `src`
- `npm.cmd run format`: format source, config, docs, and scaffold files
- `npm.cmd run test`: run Vitest, currently allowing no tests until Phase 1
- `npm.cmd run deploy`: typecheck, lint, test, then `devvit upload`

## License

MIT
