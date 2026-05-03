# Phase 0 Task 0.2 - Local Toolchain

This workspace has been prepared for the Phase 0 local toolchain on Windows PowerShell.

## Verified Locally

- Node.js: `v22.20.0`
- npm: `10.9.3` via `npm.cmd` in the local shell; the verification subprocess reports npm `11.6.3`. Both satisfy the Phase 0 requirement of npm `10.x` or higher.
- Devvit CLI: `@devvit/cli/0.12.22`
- Devvit auth: `Logged in as u/Putrid-Surprise4851`
- curl: `C:\Windows\System32\curl.exe`
- Git: `git version 2.51.1.windows.1`
- jq: repo-local `tools\bin\jq.exe`, version `jq-1.8.1`
- GitHub CLI: repo-local `tools\bin\gh.exe`, version `2.92.0`
- VS Code CLI: installed
- User PATH: includes `C:\Projects\Hackathon\Reddit\Lighthouse\tools\bin` for future terminals

`redis-cli` is optional for Phase 0 and is not currently installed.

## Commands

Use the repo-local helper tools in a PowerShell session:

```powershell
powershell -ExecutionPolicy Bypass -NoExit -Command ". .\scripts\use-local-tools.ps1"
```

Run the full Phase 0 toolchain verification:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\phase0-toolchain.ps1
```

Recreate the repo-local `jq` and `gh` binaries if `tools\bin` is missing:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install-local-tools.ps1
```

## Manual Steps

1. Restart PowerShell before checking `jq` or `gh` by bare command name. The user PATH was updated, but already-open terminals do not automatically refresh it.

2. PowerShell on this machine blocks `npm.ps1` and dot-sourced scripts under the default policy, so use `npm.cmd` in commands from the plan. Optional permanent fix:

   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
   ```

3. Authenticate GitHub CLI when you are ready to manage the GitHub repo:

   ```powershell
   gh auth login
   gh auth status
   ```

4. Install the recommended VS Code extensions when VS Code prompts from `.vscode/extensions.json`: ESLint, Prettier, GitLens, and Tailwind CSS IntelliSense.

5. If you want `jq` and `gh` globally instead of repo-local, open an Administrator PowerShell and run:

   ```powershell
   choco install jq gh -y
   ```

   The non-admin Chocolatey install attempt failed because Chocolatey could not obtain package lock access under `C:\ProgramData\chocolatey\lib`.
