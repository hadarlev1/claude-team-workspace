# One-time setup: the workspace's GitHub App

The workspace signs each teammate in with their own GitHub account through a small,
private GitHub App. It's free and takes about 5 minutes. Only the repo owner (Hadar) does this.

## 1. Create the app

1. Open **GitHub → Settings → Developer settings → GitHub Apps → New GitHub App**
   (https://github.com/settings/apps/new).
2. Fill in:
   - **GitHub App name:** `Junior Team Workspace` (any unique name).
   - **Homepage URL:** `https://github.com/hadarlev1/claude-team-workspace`.
   - **Callback URL:** leave empty.
   - **Expire user authorization tokens:** leave checked.
   - **Enable Device Flow:** check it. (This is what lets the desktop app show a short code.)
   - **Webhook → Active:** uncheck it. (The app polls GitHub; no server is needed.)
3. **Repository permissions:**
   - **Contents:** Read and write (branches, commits, publishing changes)
   - **Pull requests:** Read and write (merge requests, reviews, merging)
   - **Metadata:** Read-only (set automatically)
   - Leave everything else at "No access".
4. **Where can this GitHub App be installed?** Only on this account.
5. Press **Create GitHub App**.

## 2. Install it on the project repo

On the app's page, press **Install App** → your account → **Only select repositories** →
`claude-team-workspace` → **Install**.

## 3. Put the Client ID in the workspace

On the app's page, copy the **Client ID** (it starts with `Iv`). It is not a secret.
Paste it into `app/workspace.config.json` as `"githubAppClientId"`, or send it to Claude
in the project thread.

Do **not** generate a client secret or private key. The desktop app doesn't need them, and
they must never be committed.

## 4. Teammates

Add each teammate as a collaborator on the repo (**Settings → Collaborators**). When they
first press **Sign in with GitHub** in the workspace, GitHub asks them to approve the app
once.

## What the app can and can't do with this

- It acts as the signed-in person, with their own repo permissions, only on repos where the
  app is installed.
- Tokens expire after 8 hours and are renewed automatically. They are stored encrypted with a
  key from the macOS Keychain, on that person's Mac only.
- Anyone can revoke their sign-in at **GitHub → Settings → Applications → Authorized GitHub Apps**.
