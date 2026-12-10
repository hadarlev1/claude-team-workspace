# Claude Team Workspace (desktop app)

macOS desktop app (Electron + React + TypeScript) that connects the team to the shared repo,
shows real branches, merge requests and history, and (in later stages) runs a live preview per
branch and starts Claude Code in the right branch folder.

## Status

Stage 1 of the plan: GitHub sign-in, download the project, real branches / merge requests /
recent changes, refreshed every 60 seconds. Previews, Claude sessions, publishing, review and
merge come in the next stages.

## Run it (development)

Needs Node.js LTS and git.

```bash
cd app
npm install
npm run dev        # opens the app with hot reload
npm test           # unit + git integration tests
npm run typecheck
```

Before signing in works, the repo owner creates the GitHub App once:
[docs/github-app-setup.md](docs/github-app-setup.md).

Test the GitHub client against a real repo (uses the GitHub CLI's own sign-in):

```bash
REAL_GITHUB_REPO=owner/name npx vitest run tests/real-github.test.ts
```

## Layout

```
workspace.config.json     team-wide settings (GitHub App client ID, project repo)
src/main/                 Electron main process
  auth.ts                 sign-in state, token refresh
  github/                 device-flow sign-in, REST client (ETag-cached), Keychain token store
  git/                    system git runner (token passed per command, never saved)
  workspace/              local copy of the repo (~/ClaudeTeamWorkspace/<repo>/main)
src/preload/              the only bridge between UI and main process
src/renderer/             React UI
src/shared/               types shared by both sides
tests/                    vitest
```

## Security rules

- The app never reads, stores or forwards Claude credentials. Claude Code is always the
  official CLI, signed in by each person.
- GitHub tokens are encrypted with Electron `safeStorage` (macOS Keychain key), never shown in
  the UI, never written to git config or remote URLs, and redacted from error messages.
- The UI has no Node access; it can only call the named actions in `src/preload/index.ts`.
