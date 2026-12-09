# Project Analyzer — notes for Claude

React (Vite) client + Express/SQLite server. See [README.md](README.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Keep the docs current (mandatory)
Whenever you change behaviour, UI, endpoints, data model, configuration or dependencies, update the affected markdown **in the same change**, before committing:
- `CHANGELOG.md` — add a dated bullet at the top of the newest section (always).
- `docs/USER_GUIDE.md` — screens, workflows, defaults, troubleshooting.
- `docs/API.md` — any added/changed/removed endpoint or payload field.
- `docs/ARCHITECTURE.md` — files, data model, flows, security notes.
- `README.md` — features, setup, configuration table.
Pure refactors with no visible effect only need a CHANGELOG line. If nothing in the docs needed changing, say so explicitly in your reply.

## Conventions
- Outward actions (ADO writes, pushes) must support `dryRun` + a UI confirm checkbox.
- Never commit secrets: PAT lives in `server/data/settings.json` (git-ignored). Never put credentials in code, docs or commits.
- Bugs (`kind='bug'`) never create tasks; existing-project scans never create repo-gap/TODO tasks.
- Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Write files atomically (Write/Edit tools); in-place truncation can leave Vite with a stale module on Windows.
- Test data created while testing must be removed via `DELETE /api/projects/:id` — only ones you created.
