# Claude Team Workspace repo

This repo has two parts:

- `prototype/`: the Junior (Jr.) product prototype. Its rules and shared product context are in
  `prototype/CLAUDE.md`. Designers' Claude sessions start inside `prototype/`.
- `app/`: the Claude Team Workspace desktop app that manages branches, previews, Claude
  sessions and merges. See `app/README.md`.

Rules:
- When working on the prototype, change files only inside `prototype/`. Don't modify `app/`
  or `.github/` unless the person explicitly asks for a change to the workspace app.
- Every branch is a version of the whole product. `main` is the approved version and changes
  only through a reviewed merge request.
- Never commit secrets: no tokens, client secrets, private keys or `.env` files.
